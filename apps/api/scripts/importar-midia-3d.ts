import "dotenv/config";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";

// Importa o pacote de vídeos 3D (MP4 + thumb WebP + manifesto.csv) gerado fora do repo.
//   uso: tsx scripts/importar-midia-3d.ts <pasta-do-pacote-extraido> [seed-de-saida]
// - Só entra o exercício cujo MP4 existe na pasta (o manifesto lista todos, inclusive os pendentes).
// - Copia para MEDIA_EXERCICIOS_DIR/3d/<id>.mp4 e <id>_thumb.webp (id = slug ASCII do nome),
//   evitando acento/espaço em URL.
// - Reescreve o seed (apps/api/seeds/exercicios.seed.json) com a lista acumulada do pacote;
//   rode `pnpm seed:exercicios` depois para gravar no banco.

const pacote = resolve(process.argv[2] ?? "");
const saida = resolve(process.argv[3] ?? "seeds/exercicios.seed.json");
const midia = process.env.MEDIA_EXERCICIOS_DIR;
if (!process.argv[2] || !existsSync(pacote)) throw new Error("informe a pasta do pacote extraído");
if (!midia) throw new Error("MEDIA_EXERCICIOS_DIR não configurada");
const destino = join(resolve(midia), "3d");
mkdirSync(destino, { recursive: true });

// CSV com campos entre aspas (o prompt tem vírgulas e aspas duplicadas).
function parseCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let campo = "";
  let linha: string[] = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.some((x) => x !== "")) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

function slug(nome: string): string {
  return nome
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const csv = parseCsv(readFileSync(join(pacote, "manifesto.csv"), "utf8").replace(/^﻿/, ""));
const cab = csv[0]!;
const col = (nome: string): number => {
  const i = cab.indexOf(nome);
  if (i < 0) throw new Error(`coluna ${nome} ausente no manifesto`);
  return i;
};
const iGrupo = col("grupo"), iNome = col("exercicio"), iCaminho = col("caminho");

interface Item { id: string; nome: string; grupoMuscular: string; descricao: string; demoImagens: string[]; demoVideoUrl: string; thumbUrl: string }
const itens: Item[] = [];
const ids = new Map<string, string>();
let semArquivo = 0;
for (const r of csv.slice(1)) {
  const nome = r[iNome]!.trim();
  const caminho = r[iCaminho]!;
  const mp4 = join(pacote, join(dirname(caminho), basename(caminho, extname(caminho)) + ".mp4"));
  const thumb = mp4.replace(/\.mp4$/, "_thumb.webp");
  if (!existsSync(mp4)) { semArquivo++; continue; }
  if (!existsSync(thumb)) throw new Error(`thumb ausente: ${thumb}`);
  const id = slug(nome);
  if (ids.has(id)) throw new Error(`id repetido "${id}": "${ids.get(id)}" e "${nome}"`);
  ids.set(id, nome);
  copyFileSync(mp4, join(destino, `${id}.mp4`));
  copyFileSync(thumb, join(destino, `${id}_thumb.webp`));
  itens.push({
    id, nome, grupoMuscular: r[iGrupo]!.trim(), descricao: "", demoImagens: [],
    demoVideoUrl: `/exercicios-media/3d/${id}.mp4`, thumbUrl: `/exercicios-media/3d/${id}_thumb.webp`,
  });
}
writeFileSync(saida, JSON.stringify(itens, null, 2) + "\n");
console.log(`${itens.length} exercícios com vídeo; ${semArquivo} do manifesto ainda sem arquivo. Seed: ${saida}; mídia: ${destino}`);
