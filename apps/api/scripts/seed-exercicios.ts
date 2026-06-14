import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

// Seed do catálogo a partir do free-exercise-db (domínio público), traduzido PT-BR.
// Idempotente: upsert por id (ON CONFLICT DO NOTHING) — re-rodar não duplica nem
// sobrescreve edição. As fotos vivem FORA do git (MEDIA_EXERCICIOS_DIR); aqui só URLs.
interface SeedExercicio {
  id: string;
  nome: string;
  descricao: string;
  demoImagens: string[];
  thumbUrl: string | null;
}

const arquivo = resolve(process.argv[2] ?? "seeds/exercicios.seed.json");
// tolera BOM (arquivo pode ter sido gravado pelo PowerShell)
const seeds = JSON.parse(readFileSync(arquivo, "utf8").replace(/^﻿/, "")) as SeedExercicio[];

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main(): Promise<void> {
  let inseridos = 0;
  let pulados = 0;
  for (const s of seeds) {
    const res = await pool.query(
      `INSERT INTO exercicios (id, nome, descricao, demo_imagens, thumb_url, origem)
       VALUES ($1, $2, $3, $4, $5, 'catalogo')
       ON CONFLICT (id) DO NOTHING`,
      [s.id, s.nome, s.descricao, s.demoImagens, s.thumbUrl],
    );
    if (res.rowCount === 1) inseridos++;
    else pulados++;
  }
  console.log(`seed exercicios: ${inseridos} inseridos, ${pulados} pulados`);
  await pool.end();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
