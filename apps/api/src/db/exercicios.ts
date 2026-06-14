import type { Exercicio, ExercicioInput } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface ExercicioRow {
  id: string;
  nome: string;
  grupo_muscular: string | null;
  descricao: string;
  demo_imagens: string[];
  thumb_url: string | null;
  descanso_padrao_seg: number;
  origem: "catalogo" | "proprio";
  criado_em: Date;
}

const COLS = "id, nome, grupo_muscular, descricao, demo_imagens, thumb_url, descanso_padrao_seg, origem, criado_em";

function toExercicio(r: ExercicioRow): Exercicio {
  return {
    id: r.id,
    nome: r.nome,
    grupoMuscular: r.grupo_muscular,
    descricao: r.descricao,
    demoImagens: r.demo_imagens ?? [],
    thumbUrl: r.thumb_url,
    descansoPadraoSeg: r.descanso_padrao_seg,
    origem: r.origem,
    criadoEm: r.criado_em.toISOString(),
  };
}

export async function listar(busca?: string): Promise<Exercicio[]> {
  if (busca) {
    const { rows } = await db().query<ExercicioRow>(
      `SELECT ${COLS} FROM exercicios WHERE deleted_at IS NULL AND nome ILIKE $1 ORDER BY nome`,
      [`%${busca}%`],
    );
    return rows.map(toExercicio);
  }
  const { rows } = await db().query<ExercicioRow>(
    `SELECT ${COLS} FROM exercicios WHERE deleted_at IS NULL ORDER BY nome`,
  );
  return rows.map(toExercicio);
}

export async function buscarPorId(id: string): Promise<Exercicio | null> {
  const { rows } = await db().query<ExercicioRow>(
    `SELECT ${COLS} FROM exercicios WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
  return rows[0] ? toExercicio(rows[0]) : null;
}

export async function criarProprio(input: ExercicioInput): Promise<Exercicio> {
  const { rows } = await db().query<ExercicioRow>(
    `INSERT INTO exercicios (id, nome, grupo_muscular, descanso_padrao_seg, origem)
     VALUES ($1, $2, $3, $4, 'proprio')
     RETURNING ${COLS}`,
    [input.id, input.nome, input.grupoMuscular ?? null, input.descansoPadraoSeg ?? 90],
  );
  return toExercicio(rows[0]!);
}
