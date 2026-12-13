import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

// Seed do catálogo a partir do free-exercise-db (domínio público), traduzido PT-BR.
// Idempotente: upsert por id — re-rodar não duplica; atualiza só mídia/grupo e não
// sobrescreve nome/descrição editados. As mídias vivem FORA do git (MEDIA_EXERCICIOS_DIR); aqui só URLs.
interface SeedExercicio {
  id: string;
  nome: string;
  descricao: string;
  grupoMuscular?: string | null;
  demoImagens: string[];
  demoVideoUrl?: string | null;
  thumbUrl: string | null;
}

const arquivo = resolve(process.argv[2] ?? "seeds/exercicios.seed.json");
// tolera BOM (arquivo pode ter sido gravado pelo PowerShell)
const seeds = JSON.parse(readFileSync(arquivo, "utf8").replace(/^﻿/, "")) as SeedExercicio[];

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main(): Promise<void> {
  let inseridos = 0;
  let atualizados = 0;
  for (const s of seeds) {
    // Existente: atualiza só a mídia (e o grupo, se veio) — nome e descrição editados no banco não são sobrescritos.
    const res = await pool.query<{ inserido: boolean }>(
      `INSERT INTO exercicios (id, nome, grupo_muscular, descricao, demo_imagens, demo_video_url, thumb_url, origem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'catalogo')
       ON CONFLICT (id) DO UPDATE SET
         demo_imagens = EXCLUDED.demo_imagens,
         demo_video_url = EXCLUDED.demo_video_url,
         thumb_url = EXCLUDED.thumb_url,
         grupo_muscular = COALESCE(EXCLUDED.grupo_muscular, exercicios.grupo_muscular)
       RETURNING (xmax = 0) AS inserido`,
      [s.id, s.nome, s.grupoMuscular ?? null, s.descricao, s.demoImagens, s.demoVideoUrl ?? null, s.thumbUrl],
    );
    if (res.rows[0]?.inserido) inseridos++;
    else atualizados++;
  }
  console.log(`seed exercicios: ${inseridos} inseridos, ${atualizados} atualizados`);
  await pool.end();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
