import type { PeriodoEvolucao, SerieEvolucao } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("pool não inicializado");
  return pool;
}

const INTERVALO: Record<Exclude<PeriodoEvolucao, "tudo">, string> = {
  "1m": "1 month",
  "3m": "3 months",
};

interface Row {
  sessao_id: string;
  data: Date;
  peso: string; // NUMERIC vem como string no pg
  reps: string | number; // INTEGER vem como number, mas convertemos por segurança
}

// Séries de trabalho concluídas do exercício (do próprio usuário), do mais
// antigo ao mais novo, opcionalmente recortadas por período.
export async function buscarEvolucao(
  usuarioId: string,
  exercicioId: string,
  periodo: PeriodoEvolucao,
): Promise<SerieEvolucao[]> {
  // Fragmento SQL literal (sem dado externo): "tudo" omite o recorte; senão usa
  // o interval parametrizado em $3. Os valores reais vão sempre por $N.
  const filtroPeriodo =
    periodo === "tudo" ? "" : "AND s.concluida_em >= now() - $3::interval";
  const params: unknown[] = [usuarioId, exercicioId];
  if (periodo !== "tudo") params.push(INTERVALO[periodo]);

  const { rows } = await db().query<Row>(
    `SELECT sr.sessao_id, s.concluida_em AS data, sr.peso, sr.reps
       FROM series_registradas sr
       JOIN sessoes s ON s.id = sr.sessao_id
      WHERE s.usuario_id = $1
        AND sr.exercicio_id = $2
        AND s.status = 'concluida'
        AND sr.aquecimento = false
        AND sr.concluida = true
        AND sr.peso IS NOT NULL AND sr.peso > 0
        AND sr.reps IS NOT NULL AND sr.reps > 0
        ${filtroPeriodo}
      ORDER BY s.concluida_em ASC`,
    params,
  );

  return rows.map((r) => ({
    sessaoId: r.sessao_id,
    data: r.data.toISOString(),
    peso: Number(r.peso),
    reps: Number(r.reps),
  }));
}
