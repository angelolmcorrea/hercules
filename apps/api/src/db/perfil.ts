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

export async function buscar(): Promise<Perfil> {
  const { rows } = await db().query<PerfilRow>(
    `SELECT peso_kg, altura_cm, objetivo, atualizado_em FROM perfil WHERE id = 'unico'`,
  );
  return toPerfil(rows[0]);
}

export async function salvar(input: PerfilInput): Promise<Perfil> {
  await db().query(
    `INSERT INTO perfil (id, peso_kg, altura_cm, objetivo, atualizado_em)
     VALUES ('unico', $1, $2, $3, now())
     ON CONFLICT (id) DO UPDATE
       SET peso_kg = EXCLUDED.peso_kg, altura_cm = EXCLUDED.altura_cm,
           objetivo = EXCLUDED.objetivo, atualizado_em = now()`,
    [input.pesoKg ?? null, input.alturaCm ?? null, input.objetivo ?? null],
  );
  return buscar();
}
