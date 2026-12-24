import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PREFIXO = "/exercicios-media/";

interface ItemSeed { demoVideoUrl?: string | null; thumbUrl?: string | null; demoImagens?: string[] }

export function midiasDoSeed(seed: ItemSeed[]): string[] {
  const todas = new Set<string>();
  for (const ex of seed) {
    for (const c of [ex.demoVideoUrl, ex.thumbUrl, ...(ex.demoImagens ?? [])]) {
      if (!c) continue;
      if (!c.startsWith(PREFIXO) || c.split("/").includes("..")) throw new Error(`Caminho fora da pasta de mídia: ${c}`);
      todas.add(c);
    }
  }
  return [...todas].sort();
}

export const faltando = (caminhos: string[], existe: (c: string) => boolean): string[] => caminhos.filter((c) => !existe(c));

export function embarcar(origem: string, destinoPublico: string, seedPath: string): number {
  const caminhos = midiasDoSeed(JSON.parse(readFileSync(seedPath, "utf8")) as ItemSeed[]);
  const naOrigem = (c: string): string => join(origem, c.slice(PREFIXO.length));
  const faltam = faltando(caminhos, (c) => existsSync(naOrigem(c)));
  if (faltam.length > 0) {
    throw new Error(`Faltam ${faltam.length} arquivos de mídia em ${origem}. Primeiros: ${faltam.slice(0, 5).join(", ")}`);
  }
  for (const c of caminhos) {
    const destino = join(destinoPublico, c.slice(1));
    mkdirSync(dirname(destino), { recursive: true });
    copyFileSync(naOrigem(c), destino);
  }
  writeFileSync(join(destinoPublico, "midia-embarcada.json"), JSON.stringify(caminhos));
  return caminhos.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const n = embarcar(
    process.env.HERCULES_MIDIA_DIR ?? "C:/Cerberus/data/hercules/exercicios-media",
    join(web, "android/app/src/main/assets/public"),
    resolve(web, "../api/seeds/exercicios.seed.json"),
  );
  console.log(`Mídia embarcada: ${n} arquivos.`);
}
