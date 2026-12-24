import { randomUUID } from "node:crypto";
import type {
  Exercicio,
  ExercicioSessao,
  HistoricoSessao,
  NovaSerieInput,
  NovoExercicioSessaoInput,
  ResumoTreino,
  SerieRegistrada,
  SessaoConcluida,
  SessaoExecucao,
  SincronizarSessaoInput,
  StatusSessao,
} from "@hercules/shared";
import { montarSeriesDaFicha, type UltimaVezItem } from "@hercules/shared";
import { pool } from "./pool.js";
import { RecusaPlano, exigirEdicao, regraDaSessao } from "./plano.js";
import { buscarComExercicios } from "./rotinas.js";
import { buscarPorId as buscarExercicio } from "./exercicios.js";
import { normalizarReps } from "../lib/reps.js";

export const DESCANSO_PADRAO_SEG = 90;

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface SerieRow {
  id: string;
  rotina_exercicio_id: string | null;
  exercicio_id: string;
  num_serie: number;
  reps_alvo: string;
  reps: number | null;
  peso: string | null;
  rpe: string | null;
  aquecimento: boolean;
  concluida: boolean;
}

function toSerie(r: SerieRow): SerieRegistrada {
  return {
    id: r.id,
    numSerie: r.num_serie,
    repsAlvo: r.reps_alvo,
    reps: r.reps,
    peso: r.peso === null ? null : Number(r.peso),
    rpe: r.rpe === null ? null : Number(r.rpe),
    aquecimento: r.aquecimento,
    concluida: r.concluida,
  };
}

// Peso e reps da última sessão CONCLUÍDA de cada exercício (ignora aquecimento), em lote.
// Considera só as sessões do próprio usuário.
async function ultimaVezVarios(usuarioId: string, exercicioIds: string[]): Promise<Map<string, UltimaVezItem[]>> {
  const mapa = new Map<string, UltimaVezItem[]>();
  if (exercicioIds.length === 0) return mapa;
  const { rows } = await db().query<{ exercicio_id: string; peso: string | null; reps: number | null }>(
    `SELECT exercicio_id, peso, reps FROM (
       SELECT sr.exercicio_id, sr.peso, sr.reps, sr.num_serie,
              DENSE_RANK() OVER (PARTITION BY sr.exercicio_id ORDER BY s.concluida_em DESC, s.id DESC) AS rk
       FROM series_registradas sr
       JOIN sessoes s ON s.id = sr.sessao_id
       WHERE s.status = 'concluida' AND s.usuario_id = $2 AND sr.aquecimento = false
         AND sr.exercicio_id = ANY($1::text[])
     ) ranked
     WHERE rk = 1
     ORDER BY exercicio_id, num_serie`,
    [exercicioIds, usuarioId],
  );
  for (const r of rows) {
    const lista = mapa.get(r.exercicio_id) ?? [];
    lista.push({ peso: r.peso === null ? null : Number(r.peso), reps: r.reps });
    mapa.set(r.exercicio_id, lista);
  }
  return mapa;
}

interface SessaoRow {
  id: string;
  rotina_id: string | null;
  rotina_nome: string;
  status: StatusSessao;
  iniciada_em: Date;
  concluida_em: Date | null;
}

async function montarSessao(usuarioId: string, sessaoRow: SessaoRow): Promise<SessaoExecucao> {
  const rotina = sessaoRow.rotina_id ? await buscarComExercicios(usuarioId, sessaoRow.rotina_id) : null;
  const { rows: serieRows } = await db().query<SerieRow>(
    `SELECT id, rotina_exercicio_id, exercicio_id, num_serie, reps_alvo, reps, peso, rpe, aquecimento, concluida
     FROM series_registradas WHERE sessao_id = $1 ORDER BY posicao_ex, num_serie`,
    [sessaoRow.id],
  );
  const ultima = await ultimaVezVarios(usuarioId, [...new Set(serieRows.map((r) => r.exercicio_id))]);
  const exercicios: ExercicioSessao[] = [];
  if (rotina) {
    for (const re of rotina.exercicios) {
      const series = serieRows.filter((r) => r.rotina_exercicio_id === re.id).map(toSerie);
      if (re.bloqueado && series.length === 0) continue; // ficou de fora ao começar
      exercicios.push({
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        descansoSeg: re.descansoSeg ?? re.exercicio.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
        exercicio: re.exercicio,
        series,
        ultimaVez: (ultima.get(re.exercicioId) ?? []).map((u) => u.peso).filter((p): p is number => p !== null),
      });
    }
  }
  return {
    id: sessaoRow.id,
    rotinaId: sessaoRow.rotina_id,
    rotinaNome: sessaoRow.rotina_nome,
    status: sessaoRow.status,
    iniciadaEm: sessaoRow.iniciada_em.toISOString(),
    concluidaEm: null,
    exercicios,
  };
}

// Exercício mínimo quando o original foi removido do catálogo (usa o snapshot do nome).
function exercicioSintetico(id: string, nome: string): Exercicio {
  return {
    id,
    nome,
    grupoMuscular: null,
    descricao: "",
    demoImagens: [],
    demoVideoUrl: null,
    thumbUrl: null,
    descansoPadraoSeg: DESCANSO_PADRAO_SEG,
    origem: "catalogo",
    criadoEm: "",
  };
}

// Detalhe de uma sessão CONCLUÍDA, montado a partir do snapshot das séries
// (exercicio_nome/posicao_ex), não da rotina atual — fiel ao que foi feito mesmo
// que a ficha tenha mudado ou sido apagada.
async function montarConcluida(usuarioId: string, sessaoRow: SessaoRow): Promise<SessaoExecucao> {
  const { rows } = await db().query<SerieRow & { exercicio_nome: string; posicao_ex: number }>(
    `SELECT id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, reps, peso, rpe, aquecimento, concluida
     FROM series_registradas WHERE sessao_id = $1 ORDER BY posicao_ex, num_serie`,
    [sessaoRow.id],
  );
  const exercicios: ExercicioSessao[] = [];
  const indicePorChave = new Map<string, number>();
  for (const r of rows) {
    const chave = `${r.posicao_ex}|${r.exercicio_id}`;
    let i = indicePorChave.get(chave);
    if (i === undefined) {
      const ex = (await buscarExercicio(usuarioId, r.exercicio_id)) ?? exercicioSintetico(r.exercicio_id, r.exercicio_nome);
      exercicios.push({
        rotinaExercicioId: r.rotina_exercicio_id,
        exercicioId: r.exercicio_id,
        descansoSeg: ex.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
        exercicio: ex,
        series: [],
        ultimaVez: [],
      });
      i = exercicios.length - 1;
      indicePorChave.set(chave, i);
    }
    exercicios[i]!.series.push(toSerie(r));
  }
  return {
    id: sessaoRow.id,
    rotinaId: sessaoRow.rotina_id,
    rotinaNome: sessaoRow.rotina_nome,
    status: sessaoRow.status,
    iniciadaEm: sessaoRow.iniciada_em.toISOString(),
    concluidaEm: sessaoRow.concluida_em ? sessaoRow.concluida_em.toISOString() : null,
    exercicios,
  };
}

async function buscarSessaoRow(usuarioId: string, id: string): Promise<SessaoRow | null> {
  const { rows } = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em, concluida_em FROM sessoes WHERE id = $1 AND usuario_id = $2`,
    [id, usuarioId],
  );
  return rows[0] ?? null;
}

// Inicia (ou retoma) a sessão. Por usuário: descarta qualquer outra em andamento dele.
export async function iniciarOuRetomar(usuarioId: string, sessaoId: string, rotinaId: string): Promise<SessaoExecucao | null> {
  const rotina = await buscarComExercicios(usuarioId, rotinaId);
  if (!rotina) return null;

  const emAndamento = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em, concluida_em FROM sessoes WHERE status = 'em_andamento' AND usuario_id = $1`,
    [usuarioId],
  );
  const existenteDaRotina = emAndamento.rows.find((s) => s.rotina_id === rotinaId);
  if (existenteDaRotina) return montarSessao(usuarioId, existenteDaRotina);
  if (rotina.bloqueada) throw new RecusaPlano();
  const liberados = rotina.exercicios.filter((re) => !re.bloqueado);

  // Pré-preenche a carga das séries novas com a última usada (ignora aquecimento);
  // sem histórico, cai no peso_alvo da ficha. Reps/RPE seguem vazios.
  const ultima = await ultimaVezVarios(usuarioId, [...new Set(liberados.map((re) => re.exercicioId))]);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM sessoes WHERE status = 'em_andamento' AND usuario_id = $1`, [usuarioId]);
    await client.query(
      `INSERT INTO sessoes (id, usuario_id, rotina_id, rotina_nome) VALUES ($1, $2, $3, $4)`,
      [sessaoId, usuarioId, rotinaId, rotina.nome],
    );
    const series = montarSeriesDaFicha(
      liberados.map((re) => ({
        id: re.id,
        exercicioId: re.exercicioId,
        exercicio: { nome: re.exercicio.nome },
        posicao: re.posicao,
        series: re.series,
      })),
      Object.fromEntries(ultima),
      randomUUID,
    );
    for (const s of series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso, reps)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [s.id, sessaoId, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso, s.reps ?? null],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const row = await buscarSessaoRow(usuarioId, sessaoId);
  return row ? montarSessao(usuarioId, row) : null;
}

// Registra um treino passado já concluído na data informada (iniciada_em = concluida_em = data).
// Séries vêm da ficha, com peso pré-preenchido (última vez → peso_alvo) e marcadas como feitas.
// NÃO mexe na sessão em andamento (é só um registro histórico).
export async function criarConcluida(usuarioId: string, id: string, rotinaId: string, dataISO: string): Promise<SessaoExecucao | null> {
  const rotina = await buscarComExercicios(usuarioId, rotinaId);
  if (!rotina) return null;
  if (rotina.bloqueada) throw new RecusaPlano();
  const liberados = rotina.exercicios.filter((re) => !re.bloqueado);
  const ultima = await ultimaVezVarios(usuarioId, [...new Set(liberados.map((re) => re.exercicioId))]);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO sessoes (id, usuario_id, rotina_id, rotina_nome, status, iniciada_em, concluida_em)
       VALUES ($1, $2, $3, $4, 'concluida', $5, $5)`,
      [id, usuarioId, rotinaId, rotina.nome, dataISO],
    );
    const series = montarSeriesDaFicha(
      liberados.map((re) => ({
        id: re.id,
        exercicioId: re.exercicioId,
        exercicio: { nome: re.exercicio.nome },
        posicao: re.posicao,
        series: re.series,
      })),
      Object.fromEntries(ultima),
      randomUUID,
    );
    for (const s of series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso, reps, concluida)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)`,
        [s.id, id, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso, s.reps ?? null],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return buscar(usuarioId, id);
}

export async function removerDoHistorico(usuarioId: string, id: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `DELETE FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'concluida'`,
    [id, usuarioId],
  );
  return (rowCount ?? 0) > 0;
}

export async function buscarAtiva(usuarioId: string): Promise<SessaoExecucao | null> {
  const { rows } = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em, concluida_em FROM sessoes WHERE status = 'em_andamento' AND usuario_id = $1 ORDER BY iniciada_em DESC LIMIT 1`,
    [usuarioId],
  );
  return rows[0] ? montarSessao(usuarioId, rows[0]) : null;
}

export async function buscar(usuarioId: string, id: string): Promise<SessaoExecucao | null> {
  const row = await buscarSessaoRow(usuarioId, id);
  if (!row) return null;
  return row.status === "concluida" ? montarConcluida(usuarioId, row) : montarSessao(usuarioId, row);
}

export async function atualizarSerie(
  usuarioId: string,
  serieId: string,
  patch: { peso?: number | null; reps?: number | null; rpe?: number | null; aquecimento?: boolean; concluida?: boolean },
): Promise<boolean> {
  const sets: string[] = [];
  const valores: unknown[] = [];
  const campos: ReadonlyArray<["peso" | "reps" | "rpe" | "aquecimento" | "concluida", string]> = [
    ["peso", "peso"], ["reps", "reps"], ["rpe", "rpe"], ["aquecimento", "aquecimento"], ["concluida", "concluida"],
  ];
  for (const [campo, coluna] of campos) {
    if (patch[campo] !== undefined) {
      valores.push(patch[campo]);
      sets.push(`${coluna} = $${valores.length}`);
    }
  }
  if (sets.length === 0) return true;
  // Posse herdada da sessão pai (series_registradas não tem usuario_id próprio):
  // só atualiza se a sessão for do usuário.
  valores.push(serieId);
  const serieParam = valores.length;
  valores.push(usuarioId);
  const usuarioParam = valores.length;
  const { rowCount } = await db().query(
    `UPDATE series_registradas sr SET ${sets.join(", ")}
      WHERE sr.id = $${serieParam}
        AND EXISTS (SELECT 1 FROM sessoes s WHERE s.id = sr.sessao_id AND s.usuario_id = $${usuarioParam})`,
    valores,
  );
  if ((rowCount ?? 0) > 0 && patch.peso !== undefined) await sincronizarPesoAlvo(usuarioId, serieId);
  return (rowCount ?? 0) > 0;
}

// Reflete na ficha a carga registrada no treino EM ANDAMENTO (editar treino antigo
// no histórico não mexe no alvo atual). Ignora aquecimento e séries sem peso; séries
// avulsas (sem rotina_exercicio_id) não alteram nada. Faz duas coisas:
//  (1) peso_alvo legado (único) = top set, mantido por compatibilidade;
//  (2) prescrição por série: a k-ésima série de trabalho da sessão (ordem num_serie)
//      define a carga da k-ésima série da ficha — a ficha "aprende" o que foi feito.
async function sincronizarPesoAlvo(usuarioId: string, serieId: string): Promise<void> {
  await db().query(
    `UPDATE rotina_exercicios re
        SET peso_alvo = sub.max_peso
       FROM (
         SELECT sr.rotina_exercicio_id, MAX(sr.peso) AS max_peso
           FROM series_registradas sr
           JOIN sessoes s ON s.id = sr.sessao_id
          WHERE sr.sessao_id = (SELECT sessao_id FROM series_registradas WHERE id = $1)
            AND s.status = 'em_andamento'
            AND s.usuario_id = $2
            AND sr.rotina_exercicio_id = (SELECT rotina_exercicio_id FROM series_registradas WHERE id = $1)
            AND sr.aquecimento = false AND sr.peso IS NOT NULL
          GROUP BY sr.rotina_exercicio_id
       ) sub
      WHERE re.id = sub.rotina_exercicio_id`,
    [serieId, usuarioId],
  );
  await db().query(
    `WITH base AS (
       SELECT (SELECT sessao_id FROM series_registradas WHERE id = $1) AS sessao_id,
              (SELECT rotina_exercicio_id FROM series_registradas WHERE id = $1) AS re_id
     ),
     exec AS (
       SELECT ROW_NUMBER() OVER (ORDER BY sr.num_serie) AS rn, sr.peso
         FROM series_registradas sr
         JOIN sessoes s ON s.id = sr.sessao_id
         CROSS JOIN base
        WHERE sr.sessao_id = base.sessao_id
          AND s.status = 'em_andamento' AND s.usuario_id = $2
          AND sr.rotina_exercicio_id = base.re_id
          AND sr.aquecimento = false AND sr.peso IS NOT NULL
     ),
     presc AS (
       SELECT s.id, ROW_NUMBER() OVER (ORDER BY s.num_serie) AS rn
         FROM rotina_exercicio_series s
         CROSS JOIN base
        WHERE s.rotina_exercicio_id = base.re_id
     )
     UPDATE rotina_exercicio_series t
        SET peso_alvo = exec.peso
       FROM presc, exec
      WHERE t.id = presc.id AND presc.rn = exec.rn`,
    [serieId, usuarioId],
  );
}

export async function concluir(usuarioId: string, sessaoId: string): Promise<ResumoTreino | null> {
  const { rows } = await db().query<{ duracao_seg: number }>(
    `UPDATE sessoes SET status = 'concluida', concluida_em = now()
      WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'
      RETURNING EXTRACT(EPOCH FROM (concluida_em - iniciada_em))::int AS duracao_seg`,
    [sessaoId, usuarioId],
  );
  if (rows.length === 0) return null;
  const { rows: agg } = await db().query<{ series: string; volume: string | null }>(
    `SELECT COUNT(*) FILTER (WHERE concluida) AS series,
            SUM(peso * reps) FILTER (WHERE concluida AND aquecimento = false AND peso IS NOT NULL AND reps IS NOT NULL) AS volume
       FROM series_registradas WHERE sessao_id = $1`,
    [sessaoId],
  );
  return {
    duracaoSeg: rows[0]!.duracao_seg ?? 0,
    seriesConcluidas: Number(agg[0]?.series ?? 0),
    volumeKg: Number(agg[0]?.volume ?? 0),
  };
}

export async function descartar(usuarioId: string, sessaoId: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `DELETE FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
    [sessaoId, usuarioId],
  );
  return (rowCount ?? 0) > 0;
}

export async function historicoExercicio(usuarioId: string, exercicioId: string): Promise<HistoricoSessao[]> {
  const { rows } = await db().query<{ sessao_id: string; concluida_em: Date; peso: string | null; num_serie: number }>(
    `SELECT s.id AS sessao_id, s.concluida_em, sr.peso, sr.num_serie
     FROM sessoes s JOIN series_registradas sr ON sr.sessao_id = s.id
     WHERE s.status = 'concluida' AND s.usuario_id = $2 AND sr.exercicio_id = $1 AND sr.aquecimento = false
     ORDER BY s.concluida_em DESC, sr.num_serie`,
    [exercicioId, usuarioId],
  );
  const porSessao = new Map<string, HistoricoSessao>();
  for (const r of rows) {
    let h = porSessao.get(r.sessao_id);
    if (!h) { h = { sessaoId: r.sessao_id, data: r.concluida_em.toISOString(), pesos: [] }; porSessao.set(r.sessao_id, h); }
    if (r.peso !== null) h.pesos.push(Number(r.peso));
  }
  return [...porSessao.values()];
}

// Última carga+reps (sem aquecimento) por exercício, considerando todas as fichas do usuário.
// Reusa ultimaVezVarios. Serve ao cliente pra pré-preencher a sessão criada offline.
export async function cargasRecentes(usuarioId: string): Promise<Record<string, UltimaVezItem[]>> {
  const { rows } = await db().query<{ exercicio_id: string }>(
    `SELECT DISTINCT re.exercicio_id
       FROM rotina_exercicios re
       JOIN rotinas r ON r.id = re.rotina_id
      WHERE r.usuario_id = $1 AND r.deleted_at IS NULL`,
    [usuarioId],
  );
  const mapa = await ultimaVezVarios(usuarioId, rows.map((r) => r.exercicio_id));
  return Object.fromEntries(mapa);
}

// Sincroniza uma sessão criada offline. Idempotente: se :id já existe (do usuário),
// retorna sem duplicar — torna o retry da fila seguro. Senão, descarta outra
// em_andamento (como iniciarOuRetomar) e insere a sessão + séries com os IDS RECEBIDOS.
export async function sincronizar(
  usuarioId: string,
  id: string,
  input: SincronizarSessaoInput,
): Promise<SessaoExecucao | null> {
  const existente = await buscarSessaoRow(usuarioId, id);
  // Idempotente: já existe → devolve via buscar (roteia concluída p/ montarConcluida).
  if (existente) return buscar(usuarioId, id);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM sessoes WHERE status = 'em_andamento' AND usuario_id = $1`, [usuarioId]);
    await client.query(
      `INSERT INTO sessoes (id, usuario_id, rotina_id, rotina_nome) VALUES ($1, $2, $3, $4)`,
      [id, usuarioId, input.rotinaId, input.rotinaNome],
    );
    for (const s of input.series) {
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso, reps)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [s.id, id, s.rotinaExercicioId, s.exercicioId, s.exercicioNome, s.posicaoEx, s.numSerie, s.repsAlvo, s.peso, s.reps ?? null],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const row = await buscarSessaoRow(usuarioId, id);
  return row ? montarSessao(usuarioId, row) : null;
}

// Adiciona uma série à sessão em andamento. Idempotente (série já existe → no-op).
// Deriva posicao_ex/num_serie das séries irmãs. Só na inserção real incrementa o
// series_alvo da ficha (pras próximas execuções já virem com a série extra).
export async function adicionarSerie(
  usuarioId: string,
  sessaoId: string,
  input: NovaSerieInput,
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }

    const existe = await client.query(
      `SELECT 1 FROM series_registradas WHERE id = $1 AND sessao_id = $2`,
      [input.serieId, sessaoId],
    );
    if (existe.rowCount === 0) {
      const meta = await client.query<{ pos: number | null; maxn: number }>(
        `SELECT MIN(posicao_ex) AS pos, COALESCE(MAX(num_serie), 0) AS maxn
           FROM series_registradas WHERE sessao_id = $1 AND rotina_exercicio_id = $2`,
        [sessaoId, input.rotinaExercicioId],
      );
      // Teto de 12 séries por exercício (igual ao editor): a 13ª vira no-op idempotente.
      if ((meta.rows[0]?.maxn ?? 0) >= 12) { await client.query("COMMIT"); return buscar(usuarioId, sessaoId); }
      let posicaoEx = meta.rows[0]?.pos ?? null;
      if (posicaoEx === null) {
        const re = await client.query<{ posicao: number }>(
          `SELECT posicao FROM rotina_exercicios WHERE id = $1`,
          [input.rotinaExercicioId],
        );
        posicaoEx = re.rows[0]?.posicao ?? 0;
      }
      const regra = await regraDaSessao(client, usuarioId, sessaoId, [input.rotinaExercicioId]);
      const numSerie = (meta.rows[0]?.maxn ?? 0) + 1;
      await client.query(
        `INSERT INTO series_registradas
           (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [input.serieId, sessaoId, input.rotinaExercicioId, input.exercicioId, input.exercicioNome, posicaoEx, numSerie, input.repsAlvo, input.peso],
      );
      // Sincroniza a ficha: adiciona a série à prescrição (mesma reps/carga) e
      // realinha series_alvo com a contagem real. Só se a rotina for do usuário.
      // FOR UPDATE serializa com o full-replace do editor na mesma rotina_exercicio_id.
      const ehDoUsuario = await client.query(
        `SELECT 1 FROM rotina_exercicios re
          WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)
          FOR UPDATE OF re`,
        [input.rotinaExercicioId, usuarioId],
      );
      if (regra === "livre" && (ehDoUsuario.rowCount ?? 0) > 0) {
        await client.query(
          `INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
           SELECT $1, $2, COALESCE(MAX(num_serie), 0) + 1, $3, $4
             FROM rotina_exercicio_series WHERE rotina_exercicio_id = $2`,
          [randomUUID(), input.rotinaExercicioId, normalizarReps(input.repsAlvo), input.peso],
        );
        await client.query(
          `UPDATE rotina_exercicios re
              SET series_alvo = (SELECT count(*) FROM rotina_exercicio_series WHERE rotina_exercicio_id = re.id)
            WHERE re.id = $1`,
          [input.rotinaExercicioId],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally { client.release(); }
  return buscar(usuarioId, sessaoId);
}

// Adiciona um exercício inteiro com a sessão em andamento. Cria o vínculo na FICHA
// (persiste pras próximas execuções, como o "Adicionar série" faz) no fim da ordem,
// com 3 séries de 12, e semeia as series_registradas na sessão pra ele já aparecer.
// Requer ficha viva do usuário (a sessão ativa deriva os exercícios da rotina atual).
// Idempotente por rotinaExercicioId (retry não duplica).
const SERIES_PADRAO = 3;
export async function adicionarExercicioSessao(
  usuarioId: string,
  sessaoId: string,
  input: NovoExercicioSessaoInput,
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const sess = await client.query<{ rotina_id: string | null }>(
      `SELECT rotina_id FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (sess.rowCount === 0) { await client.query("ROLLBACK"); return null; }
    const rotinaId = sess.rows[0]!.rotina_id;
    if (!rotinaId) { await client.query("ROLLBACK"); return null; } // sessão sem ficha viva

    const jaExiste = await client.query(`SELECT 1 FROM rotina_exercicios WHERE id = $1`, [input.rotinaExercicioId]);
    if (jaExiste.rowCount === 0) {
      await exigirEdicao(client, usuarioId, rotinaId);
      const exRow = await client.query<{ nome: string }>(`SELECT nome FROM exercicios WHERE id = $1`, [input.exercicioId]);
      if (exRow.rowCount === 0) { await client.query("ROLLBACK"); return null; } // exercício inexistente
      const nome = exRow.rows[0]!.nome;

      const posRes = await client.query<{ pos: number }>(
        `SELECT COALESCE(MAX(posicao), -1) + 1 AS pos FROM rotina_exercicios WHERE rotina_id = $1`,
        [rotinaId],
      );
      const posicao = posRes.rows[0]!.pos;

      // 1) vínculo na ficha — WHERE EXISTS garante posse e ficha não apagada.
      const ins = await client.query(
        `INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao, series_alvo, reps_alvo, descanso_seg, peso_alvo)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8
          WHERE EXISTS (SELECT 1 FROM rotinas r WHERE r.id = $2 AND r.usuario_id = $9 AND r.deleted_at IS NULL)`,
        [input.rotinaExercicioId, rotinaId, input.exercicioId, posicao, SERIES_PADRAO, "12", null, null, usuarioId],
      );
      if ((ins.rowCount ?? 0) === 0) { await client.query("ROLLBACK"); return null; } // ficha não é do usuário/apagada

      for (let n = 1; n <= SERIES_PADRAO; n++) {
        // séries planejadas da ficha
        await client.query(
          `INSERT INTO rotina_exercicio_series (id, rotina_exercicio_id, num_serie, reps_alvo, peso_alvo)
           VALUES ($1, $2, $3, $4, $5)`,
          [randomUUID(), input.rotinaExercicioId, n, "12", null],
        );
        // séries registradas na sessão (fazem o exercício aparecer já na sessão ativa)
        await client.query(
          `INSERT INTO series_registradas
             (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [randomUUID(), sessaoId, input.rotinaExercicioId, input.exercicioId, nome, posicao, n, "12"],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally { client.release(); }
  return buscar(usuarioId, sessaoId);
}

// Reordena os exercícios da sessão em andamento: reescreve posicao_ex das séries de
// cada rotina_exercicio_id segundo `ordem`, e sincroniza a posicao da ficha (decisão:
// reordenar no treino reflete na ficha). Em transação, ownership-guarded.
export async function reordenarSessao(
  usuarioId: string,
  sessaoId: string,
  ordem: string[],
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }
    // `ordem` tem que conter exatamente os exercícios (rotina_exercicio_id) da sessão —
    // senão uma lista parcial (ex.: vinda da fila offline) deixaria posicao_ex incoerente.
    const { rows: blocos } = await client.query<{ reid: string }>(
      `SELECT DISTINCT rotina_exercicio_id AS reid FROM series_registradas
        WHERE sessao_id = $1 AND rotina_exercicio_id IS NOT NULL`,
      [sessaoId],
    );
    const atuais = blocos.map((b) => b.reid);
    if (atuais.length !== ordem.length || !atuais.every((reid) => ordem.includes(reid))) {
      await client.query("ROLLBACK");
      return null;
    }
    const regra = await regraDaSessao(client, usuarioId, sessaoId, ordem);
    for (let i = 0; i < ordem.length; i++) {
      const reId = ordem[i]!;
      await client.query(
        `UPDATE series_registradas SET posicao_ex = $3 WHERE sessao_id = $1 AND rotina_exercicio_id = $2`,
        [sessaoId, reId, i],
      );
      if (regra === "livre") await client.query(
        `UPDATE rotina_exercicios re SET posicao = $2
           WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $3)`,
        [reId, i, usuarioId],
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return buscar(usuarioId, sessaoId);
}

// Remove uma série da sessão em andamento. Idempotente (série inexistente → no-op).
// Renumera as irmãs (num_serie 1..n) e, só quando apagou de fato, decrementa o
// series_alvo da ficha (mínimo 1). Ownership-guarded.
export async function removerSerie(
  usuarioId: string,
  sessaoId: string,
  serieId: string,
): Promise<SessaoExecucao | null> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const dono = await client.query(
      `SELECT 1 FROM sessoes WHERE id = $1 AND usuario_id = $2 AND status = 'em_andamento'`,
      [sessaoId, usuarioId],
    );
    if (dono.rowCount === 0) { await client.query("ROLLBACK"); return null; }

    const alvo = await client.query<{ rotina_exercicio_id: string | null }>(
      `SELECT rotina_exercicio_id FROM series_registradas WHERE id = $1 AND sessao_id = $2`,
      [serieId, sessaoId],
    );
    const reId = alvo.rows[0]?.rotina_exercicio_id ?? null;
    const regra = alvo.rows[0] ? await regraDaSessao(client, usuarioId, sessaoId, reId ? [reId] : []) : "livre";
    const del = await client.query(`DELETE FROM series_registradas WHERE id = $1 AND sessao_id = $2`, [serieId, sessaoId]);
    if ((del.rowCount ?? 0) > 0 && reId) {
      await client.query(
        `WITH ord AS (
           SELECT id, ROW_NUMBER() OVER (ORDER BY num_serie) AS rn
             FROM series_registradas WHERE sessao_id = $1 AND rotina_exercicio_id = $2
         )
         UPDATE series_registradas sr SET num_serie = ord.rn FROM ord WHERE sr.id = ord.id`,
        [sessaoId, reId],
      );
      // Sincroniza a ficha: remove a última série da prescrição (mín. 1) e
      // realinha series_alvo. Só se a rotina for do usuário.
      // FOR UPDATE serializa com o full-replace do editor na mesma rotina_exercicio_id.
      const ehDoUsuario = await client.query(
        `SELECT 1 FROM rotina_exercicios re
          WHERE re.id = $1 AND EXISTS (SELECT 1 FROM rotinas r WHERE r.id = re.rotina_id AND r.usuario_id = $2)
          FOR UPDATE OF re`,
        [reId, usuarioId],
      );
      if (regra === "livre" && (ehDoUsuario.rowCount ?? 0) > 0) {
        await client.query(
          `DELETE FROM rotina_exercicio_series
            WHERE id = (SELECT id FROM rotina_exercicio_series WHERE rotina_exercicio_id = $1 ORDER BY num_serie DESC LIMIT 1)
              AND (SELECT count(*) FROM rotina_exercicio_series WHERE rotina_exercicio_id = $1) > 1`,
          [reId],
        );
        await client.query(
          `UPDATE rotina_exercicios re
              SET series_alvo = (SELECT count(*) FROM rotina_exercicio_series WHERE rotina_exercicio_id = re.id)
            WHERE re.id = $1`,
          [reId],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK"); throw err;
  } finally { client.release(); }
  return buscar(usuarioId, sessaoId);
}

export async function listarConcluidas(usuarioId: string): Promise<SessaoConcluida[]> {
  const { rows } = await db().query<{ id: string; rotina_id: string | null; rotina_nome: string; concluida_em: Date }>(
    `SELECT id, rotina_id, rotina_nome, concluida_em FROM sessoes WHERE status = 'concluida' AND usuario_id = $1 ORDER BY concluida_em DESC`,
    [usuarioId],
  );
  return rows.map((r) => ({ id: r.id, rotinaId: r.rotina_id, rotinaNome: r.rotina_nome, concluidaEm: r.concluida_em.toISOString() }));
}
