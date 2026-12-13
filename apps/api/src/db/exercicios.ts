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
  demo_video_url: string | null;
  thumb_url: string | null;
  descanso_padrao_seg: number;
  origem: "catalogo" | "proprio";
  criado_em: Date;
}

const COLS = "id, nome, grupo_muscular, descricao, demo_imagens, demo_video_url, thumb_url, descanso_padrao_seg, origem, criado_em";

function toExercicio(r: ExercicioRow): Exercicio {
  return {
    id: r.id,
    nome: r.nome,
    grupoMuscular: r.grupo_muscular,
    descricao: r.descricao,
    demoImagens: r.demo_imagens ?? [],
    demoVideoUrl: r.demo_video_url,
    thumbUrl: r.thumb_url,
    descansoPadraoSeg: r.descanso_padrao_seg,
    origem: r.origem,
    criadoEm: r.criado_em.toISOString(),
  };
}

// Visíveis ao usuário: os próprios (usuario_id = $u) + o catálogo global (usuario_id IS NULL).
export async function listar(usuarioId: string, busca?: string): Promise<Exercicio[]> {
  if (busca) {
    const { rows } = await db().query<ExercicioRow>(
      `SELECT ${COLS} FROM exercicios
        WHERE deleted_at IS NULL AND (usuario_id = $1 OR usuario_id IS NULL)
          AND unaccent(nome) ILIKE unaccent($2) ORDER BY nome`,
      [usuarioId, `%${busca}%`],
    );
    return rows.map(toExercicio);
  }
  const { rows } = await db().query<ExercicioRow>(
    `SELECT ${COLS} FROM exercicios
      WHERE deleted_at IS NULL AND (usuario_id = $1 OR usuario_id IS NULL) ORDER BY nome`,
    [usuarioId],
  );
  return rows.map(toExercicio);
}

export async function buscarPorId(usuarioId: string, id: string): Promise<Exercicio | null> {
  const { rows } = await db().query<ExercicioRow>(
    `SELECT ${COLS} FROM exercicios
      WHERE id = $1 AND deleted_at IS NULL AND (usuario_id = $2 OR usuario_id IS NULL)`,
    [id, usuarioId],
  );
  return rows[0] ? toExercicio(rows[0]) : null;
}

export async function criarProprio(usuarioId: string, input: ExercicioInput): Promise<Exercicio> {
  const { rows } = await db().query<ExercicioRow>(
    `INSERT INTO exercicios (id, usuario_id, nome, grupo_muscular, descanso_padrao_seg, origem)
     VALUES ($1, $2, $3, $4, $5, 'proprio')
     RETURNING ${COLS}`,
    [input.id, usuarioId, input.nome, input.grupoMuscular ?? null, input.descansoPadraoSeg ?? 90],
  );
  return toExercicio(rows[0]!);
}
