import { randomUUID } from "node:crypto";
import { ulid } from "ulid";
import type { PoolClient } from "pg";
import { FICHAS_INICIAIS, prescricao, type DiasIniciais, type FichaInicial } from "../lib/fichas-iniciais.js";
import { NONCE_MS } from "../lib/nonce.js";
import { emTransacao, pool } from "./pool.js";
import { inserirTreino } from "./treinos.js";

export function ehDuplicado(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === "23505";
}

type NovaConta =
  | { metodo: "email"; nome: string; email: string; senhaHash: string; termosVersao: string }
  | { metodo: "google"; nome: string; email: string; googleId: string; termosVersao: string };

export async function criarConta(c: PoolClient, n: NovaConta): Promise<string> {
  const id = ulid();
  await c.query(
    `INSERT INTO usuarios (id, metodo, nome, email, senha_hash, google_id, termos_versao, termos_aceitos_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())`,
    [id, n.metodo, n.nome, n.email, n.metodo === "email" ? n.senhaHash : null, n.metodo === "google" ? n.googleId : null, n.termosVersao],
  );
  return id;
}

// As chaves estrangeiras apagam em cascata fichas, treinos, corridas, perfil, exercícios
// próprios e acessos. O bloqueio impede dois admins de saírem ao mesmo tempo.
export async function excluirConta(id: string): Promise<"ok" | "ultimo-admin" | "inexistente"> {
  return emTransacao(async (c) => {
    const { rows } = await c.query<{ id: string }>(`SELECT id FROM usuarios WHERE admin ORDER BY id FOR UPDATE`);
    if (rows.length === 1 && rows[0]!.id === id) return "ultimo-admin";
    const alvo = await c.query<{ email: string | null }>(`DELETE FROM usuarios WHERE id = $1 RETURNING email`, [id]);
    if (alvo.rowCount === 0) return "inexistente";
    if (alvo.rows[0]!.email) {
      await c.query(`DELETE FROM codigos_email WHERE email = $1`, [alvo.rows[0]!.email]);
      // Tira o endereço, mas mantém a contagem do teto diário de envios.
      await c.query(`UPDATE envios_email SET email = '' WHERE email = $1`, [alvo.rows[0]!.email]);
    }
    return "ok";
  });
}

const DIAS: DiasIniciais[] = [2, 3, 4];

// Cria os três treinos prontos; `dias` é o que começa ativo (nulo = escolher depois).
// Só a primeira chamada grava; repetir não duplica.
export async function concluirBoasVindas(usuarioId: string, dias: DiasIniciais | null): Promise<void> {
  await emTransacao(async (c) => {
    const primeira = await c.query(`UPDATE usuarios SET boas_vindas_em = now() WHERE id = $1 AND boas_vindas_em IS NULL`, [usuarioId]);
    if (primeira.rowCount !== 1) return;
    for (const [p, d] of DIAS.entries()) {
      const treinoId = ulid();
      await inserirTreino(c, usuarioId, { id: treinoId, nome: `Treino ${d} dias`, posicao: p, ativo: d === dias });
      for (const [i, ficha] of FICHAS_INICIAIS[d].entries()) await inserirFichaPronta(c, usuarioId, treinoId, i, ficha);
    }
  });
}

async function inserirFichaPronta(c: PoolClient, usuarioId: string, treinoId: string, posicao: number, ficha: FichaInicial): Promise<void> {
  const rotinaId = ulid();
  await c.query(`INSERT INTO rotinas (id, usuario_id, treino_id, nome, posicao, dias_semana, pronta) VALUES ($1, $2, $3, $4, $5, $6, true)`,
    [rotinaId, usuarioId, treinoId, ficha.nome, posicao, ficha.dias]);
  for (const [j, exercicioId] of ficha.exercicios.entries()) {
    const { reps, descansoSeg } = prescricao(exercicioId);
    const vinculo = ulid();
    await c.query(
      `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg) VALUES ($1, $2, $3, $4, 3, $5, $6)`,
      [vinculo, rotinaId, exercicioId, j, reps, descansoSeg]);
    for (let n = 1; n <= 3; n++) {
      await c.query(`INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo) VALUES ($1, $2, $3, $4)`, [randomUUID(), vinculo, n, reps]);
    }
  }
}

// true só na primeira vez: o mesmo token do Google não abre duas sessões.
export async function gastarNonce(c: Pick<PoolClient, "query">, nonce: string): Promise<boolean> {
  const r = await c.query(`INSERT INTO nonces_usados (nonce, expira_em) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [nonce, new Date(Date.now() + NONCE_MS)]);
  return r.rowCount === 1;
}
