import { ulid } from "ulid";
import type { Perfil, PerfilInput } from "@hercules/shared";
import { pool } from "./pool.js";

function db() {
  if (!pool) throw new Error("DATABASE_URL não configurada — não há pool de Postgres");
  return pool;
}

interface PerfilRow {
  peso_kg: string | null;
  altura_cm: number | null;
  objetivo: Perfil["objetivo"];
  atualizado_em: Date;
}

function toPerfil(r: PerfilRow | undefined): Perfil {
  if (!r) return { pesoKg: null, alturaCm: null, objetivo: null, atualizadoEm: null };
  return {
    pesoKg: r.peso_kg === null ? null : Number(r.peso_kg),
    alturaCm: r.altura_cm,
    objetivo: r.objetivo,
    atualizadoEm: r.atualizado_em.toISOString(),
  };
}

export async function buscar(usuarioId: string): Promise<Perfil> {
  const { rows } = await db().query<PerfilRow>(
    `SELECT peso_kg, altura_cm, objetivo, atualizado_em FROM perfil WHERE usuario_id = $1`,
    [usuarioId],
  );
  return toPerfil(rows[0]);
}

// Upsert por usuario_id (há UNIQUE em usuario_id). Como perfil.id perdeu o default,
// geramos um ULID no INSERT; no conflito (linha já existe) só atualizamos os campos.
export async function salvar(usuarioId: string, input: PerfilInput): Promise<Perfil> {
  await db().query(
    `INSERT INTO perfil (id, usuario_id, peso_kg, altura_cm, objetivo, atualizado_em)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (usuario_id) DO UPDATE
       SET peso_kg = EXCLUDED.peso_kg, altura_cm = EXCLUDED.altura_cm,
           objetivo = EXCLUDED.objetivo, atualizado_em = now()`,
    [ulid(), usuarioId, input.pesoKg ?? null, input.alturaCm ?? null, input.objetivo ?? null],
  );
  return buscar(usuarioId);
}
