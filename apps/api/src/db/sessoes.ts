import { randomUUID } from "node:crypto";
import type {
  Exercicio,
  ExercicioSessao,
  HistoricoSessao,
  ResumoTreino,
  SerieRegistrada,
  SessaoConcluida,
  SessaoExecucao,
  StatusSessao,
} from "@hercules/shared";
import { pool } from "./pool.js";
import { buscarComExercicios } from "./rotinas.js";
import { buscarPorId as buscarExercicio } from "./exercicios.js";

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

// Pesos da última sessão CONCLUÍDA de cada exercício (ignora aquecimento), em lote.
async function ultimaVezVarios(exercicioIds: string[]): Promise<Map<string, number[]>> {
  const mapa = new Map<string, number[]>();
  if (exercicioIds.length === 0) return mapa;
  const { rows } = await db().query<{ exercicio_id: string; peso: string | null }>(
    `SELECT exercicio_id, peso FROM (
       SELECT sr.exercicio_id, sr.peso, sr.num_serie,
              DENSE_RANK() OVER (PARTITION BY sr.exercicio_id ORDER BY s.concluida_em DESC, s.id DESC) AS rk
       FROM series_registradas sr
       JOIN sessoes s ON s.id = sr.sessao_id
       WHERE s.status = 'concluida' AND sr.aquecimento = false
         AND sr.exercicio_id = ANY($1::text[])
     ) ranked
     WHERE rk = 1
     ORDER BY exercicio_id, num_serie`,
    [exercicioIds],
  );
  for (const r of rows) {
    if (r.peso === null) continue;
    const lista = mapa.get(r.exercicio_id) ?? [];
    lista.push(Number(r.peso));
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
}

async function montarSessao(sessaoRow: SessaoRow): Promise<SessaoExecucao> {
  const rotina = sessaoRow.rotina_id ? await buscarComExercicios(sessaoRow.rotina_id) : null;
  const { rows: serieRows } = await db().query<SerieRow>(
    `SELECT id, rotina_exercicio_id, exercicio_id, num_serie, reps_alvo, reps, peso, rpe, aquecimento, concluida
     FROM series_registradas WHERE sessao_id = $1 ORDER BY posicao_ex, num_serie`,
    [sessaoRow.id],
  );
  const ultima = await ultimaVezVarios([...new Set(serieRows.map((r) => r.exercicio_id))]);
  const exercicios: ExercicioSessao[] = [];
  if (rotina) {
    for (const re of rotina.exercicios) {
      exercicios.push({
        rotinaExercicioId: re.id,
        exercicioId: re.exercicioId,
        descansoSeg: re.descansoSeg ?? re.exercicio.descansoPadraoSeg ?? DESCANSO_PADRAO_SEG,
        exercicio: re.exercicio,
        series: serieRows.filter((r) => r.rotina_exercicio_id === re.id).map(toSerie),
        ultimaVez: ultima.get(re.exercicioId) ?? [],
      });
    }
  }
  return {
    id: sessaoRow.id,
    rotinaId: sessaoRow.rotina_id,
    rotinaNome: sessaoRow.rotina_nome,
    status: sessaoRow.status,
    iniciadaEm: sessaoRow.iniciada_em.toISOString(),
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
    thumbUrl: null,
    descansoPadraoSeg: DESCANSO_PADRAO_SEG,
    origem: "catalogo",
    criadoEm: "",
  };
}

// Detalhe de uma sessão CONCLUÍDA, montado a partir do snapshot das séries
// (exercicio_nome/posicao_ex), não da rotina atual — fiel ao que foi feito mesmo
// que a ficha tenha mudado ou sido apagada.
async function montarConcluida(sessaoRow: SessaoRow): Promise<SessaoExecucao> {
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
      const ex = (await buscarExercicio(r.exercicio_id)) ?? exercicioSintetico(r.exercicio_id, r.exercicio_nome);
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
    exercicios,
  };
}

async function buscarSessaoRow(id: string): Promise<SessaoRow | null> {
  const { rows } = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em FROM sessoes WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Inicia (ou retoma) a sessão. Single-user: descarta qualquer outra em andamento.
export async function iniciarOuRetomar(sessaoId: string, rotinaId: string): Promise<SessaoExecucao | null> {
  const rotina = await buscarComExercicios(rotinaId);
  if (!rotina) return null;

  const emAndamento = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em FROM sessoes WHERE status = 'em_andamento'`,
  );
  const existenteDaRotina = emAndamento.rows.find((s) => s.rotina_id === rotinaId);
  if (existenteDaRotina) return montarSessao(existenteDaRotina);

  // Pré-preenche a carga das séries novas com a última usada (ignora aquecimento);
  // sem histórico, cai no peso_alvo da ficha. Reps/RPE seguem vazios.
  const ultima = await ultimaVezVarios([...new Set(rotina.exercicios.map((re) => re.exercicioId))]);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM sessoes WHERE status = 'em_andamento'`);
    await client.query(
      `INSERT INTO sessoes (id, rotina_id, rotina_nome) VALUES ($1, $2, $3)`,
      [sessaoId, rotinaId, rotina.nome],
    );
    for (const re of rotina.exercicios) {
      const n = re.seriesAlvo && re.seriesAlvo > 0 ? re.seriesAlvo : 3;
      const pesos = ultima.get(re.exercicioId) ?? [];
      for (let i = 0; i < n; i++) {
        const peso = pesos[i] ?? re.pesoAlvo ?? null;
        await client.query(
          `INSERT INTO series_registradas
             (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [randomUUID(), sessaoId, re.id, re.exercicioId, re.exercicio.nome, re.posicao, i + 1, re.repsAlvo ?? "", peso],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const row = await buscarSessaoRow(sessaoId);
  return row ? montarSessao(row) : null;
}

// Registra um treino passado já concluído na data informada (iniciada_em = concluida_em = data).
// Séries vêm da ficha, com peso pré-preenchido (última vez → peso_alvo) e marcadas como feitas.
// NÃO mexe na sessão em andamento (é só um registro histórico).
export async function criarConcluida(id: string, rotinaId: string, dataISO: string): Promise<SessaoExecucao | null> {
  const rotina = await buscarComExercicios(rotinaId);
  if (!rotina) return null;
  const ultima = await ultimaVezVarios([...new Set(rotina.exercicios.map((re) => re.exercicioId))]);

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO sessoes (id, rotina_id, rotina_nome, status, iniciada_em, concluida_em)
       VALUES ($1, $2, $3, 'concluida', $4, $4)`,
      [id, rotinaId, rotina.nome, dataISO],
    );
    for (const re of rotina.exercicios) {
      const n = re.seriesAlvo && re.seriesAlvo > 0 ? re.seriesAlvo : 3;
      const pesos = ultima.get(re.exercicioId) ?? [];
      for (let i = 0; i < n; i++) {
        const peso = pesos[i] ?? re.pesoAlvo ?? null;
        await client.query(
          `INSERT INTO series_registradas
             (id, sessao_id, rotina_exercicio_id, exercicio_id, exercicio_nome, posicao_ex, num_serie, reps_alvo, peso, concluida)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)`,
          [randomUUID(), id, re.id, re.exercicioId, re.exercicio.nome, re.posicao, i + 1, re.repsAlvo ?? "", peso],
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return buscar(id);
}

export async function removerDoHistorico(id: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `DELETE FROM sessoes WHERE id = $1 AND status = 'concluida'`,
    [id],
  );
  return (rowCount ?? 0) > 0;
}

export async function buscarAtiva(): Promise<SessaoExecucao | null> {
  const { rows } = await db().query<SessaoRow>(
    `SELECT id, rotina_id, rotina_nome, status, iniciada_em FROM sessoes WHERE status = 'em_andamento' ORDER BY iniciada_em DESC LIMIT 1`,
  );
  return rows[0] ? montarSessao(rows[0]) : null;
}

export async function buscar(id: string): Promise<SessaoExecucao | null> {
  const row = await buscarSessaoRow(id);
  if (!row) return null;
  return row.status === "concluida" ? montarConcluida(row) : montarSessao(row);
}

export async function atualizarSerie(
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
  valores.push(serieId);
  const { rowCount } = await db().query(
    `UPDATE series_registradas SET ${sets.join(", ")} WHERE id = $${valores.length}`,
    valores,
  );
  if (patch.peso !== undefined) await sincronizarPesoAlvo(serieId);
  return (rowCount ?? 0) > 0;
}

// Reflete na ficha (rotina_exercicios.peso_alvo) o top set da sessão: o maior peso
// de trabalho registrado (ignora aquecimento e séries sem peso). Só vale pro treino
// EM ANDAMENTO — editar um treino antigo no histórico não mexe no alvo atual da ficha.
// Séries avulsas (sem rotina_exercicio_id) ou sessão só com peso null não alteram nada.
async function sincronizarPesoAlvo(serieId: string): Promise<void> {
  await db().query(
    `UPDATE rotina_exercicios re
        SET peso_alvo = sub.max_peso
       FROM (
         SELECT sr.rotina_exercicio_id, MAX(sr.peso) AS max_peso
           FROM series_registradas sr
           JOIN sessoes s ON s.id = sr.sessao_id
          WHERE sr.sessao_id = (SELECT sessao_id FROM series_registradas WHERE id = $1)
            AND s.status = 'em_andamento'
            AND sr.rotina_exercicio_id = (SELECT rotina_exercicio_id FROM series_registradas WHERE id = $1)
            AND sr.aquecimento = false AND sr.peso IS NOT NULL
          GROUP BY sr.rotina_exercicio_id
       ) sub
      WHERE re.id = sub.rotina_exercicio_id`,
    [serieId],
  );
}

export async function concluir(sessaoId: string): Promise<ResumoTreino | null> {
  const { rows } = await db().query<{ duracao_seg: number }>(
    `UPDATE sessoes SET status = 'concluida', concluida_em = now()
      WHERE id = $1 AND status = 'em_andamento'
      RETURNING EXTRACT(EPOCH FROM (concluida_em - iniciada_em))::int AS duracao_seg`,
    [sessaoId],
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

export async function descartar(sessaoId: string): Promise<boolean> {
  const { rowCount } = await db().query(
    `DELETE FROM sessoes WHERE id = $1 AND status = 'em_andamento'`,
    [sessaoId],
  );
  return (rowCount ?? 0) > 0;
}

export async function historicoExercicio(exercicioId: string): Promise<HistoricoSessao[]> {
  const { rows } = await db().query<{ sessao_id: string; concluida_em: Date; peso: string | null; num_serie: number }>(
    `SELECT s.id AS sessao_id, s.concluida_em, sr.peso, sr.num_serie
     FROM sessoes s JOIN series_registradas sr ON sr.sessao_id = s.id
     WHERE s.status = 'concluida' AND sr.exercicio_id = $1 AND sr.aquecimento = false
     ORDER BY s.concluida_em DESC, sr.num_serie`,
    [exercicioId],
  );
  const porSessao = new Map<string, HistoricoSessao>();
  for (const r of rows) {
    let h = porSessao.get(r.sessao_id);
    if (!h) { h = { sessaoId: r.sessao_id, data: r.concluida_em.toISOString(), pesos: [] }; porSessao.set(r.sessao_id, h); }
    if (r.peso !== null) h.pesos.push(Number(r.peso));
  }
  return [...porSessao.values()];
}

export async function listarConcluidas(): Promise<SessaoConcluida[]> {
  const { rows } = await db().query<{ id: string; rotina_id: string | null; rotina_nome: string; concluida_em: Date }>(
    `SELECT id, rotina_id, rotina_nome, concluida_em FROM sessoes WHERE status = 'concluida' ORDER BY concluida_em DESC`,
  );
  return rows.map((r) => ({ id: r.id, rotinaId: r.rotina_id, rotinaNome: r.rotina_nome, concluidaEm: r.concluida_em.toISOString() }));
}
