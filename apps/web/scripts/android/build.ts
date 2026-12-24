// Uso: VITE_API_URL=... pnpm android:build <assembleDebug|installDebug|assembleRelease|bundleRelease>
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { embarcar } from "./embarcar-midia.ts";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const TAREFAS = ["assembleDebug", "installDebug", "assembleRelease", "bundleRelease"];
const tarefa = process.argv[2] ?? "";
if (!TAREFAS.includes(tarefa)) throw new Error(`Tarefa inválida. Use: ${TAREFAS.join(", ")}`);

const api = process.env.VITE_API_URL;
if (tarefa.endsWith("Release") && process.env.VITE_LOJA_SIMULADA) throw new Error("Release não pode levar a loja simulada.");
if (!api) throw new Error("Defina VITE_API_URL: sem ela o app chama a si mesmo.");
if (tarefa.endsWith("Release") && !api.startsWith("https://")) throw new Error("Release exige VITE_API_URL com https.");
if (tarefa.endsWith("Release") && !process.env.VITE_GOOGLE_CLIENT_ID) throw new Error("Release exige VITE_GOOGLE_CLIENT_ID: sem ele o app sai sem o login com Google.");

function acharJdk21(): string {
  const base = "C:/Users/angel/.jdks/hercules-21";
  const pasta = existsSync(base) ? readdirSync(base).find((n) => n.startsWith("jdk-21")) : undefined;
  if (!pasta) throw new Error(`JDK 21 não encontrado em ${base}.`);
  return join(base, pasta);
}

const env = {
  ...process.env,
  JAVA_HOME: process.env.HERCULES_JDK21 ?? acharJdk21(),
  ANDROID_HOME: process.env.ANDROID_HOME ?? "C:/android-sdk",
};

function rodar(comando: string, cwd: string): void {
  const r = spawnSync(comando, { cwd, env, stdio: "inherit", shell: true });
  if (r.status !== 0) throw new Error(`Falhou (${r.status}): ${comando}`);
}

rodar("pnpm build", web);
// O sync recria assets/public, então a mídia entra sempre depois dele.
rodar("npx cap sync android", web);
const n = embarcar(
  process.env.HERCULES_MIDIA_DIR ?? "C:/Cerberus/data/hercules/exercicios-media",
  join(web, "android/app/src/main/assets/public"),
  resolve(web, "../api/seeds/exercicios.seed.json"),
);
console.log(`Mídia embarcada: ${n} arquivos.`);
const android = join(web, "android");
rodar(`"${join(android, "gradlew.bat")}" ${tarefa}`, android);

// O manifesto final junta o de todos os plugins: rastreador nenhum pode entrar por ali.
const variante = tarefa.endsWith("Release") ? "release" : "debug";
const manifesto = readFileSync(
  join(android, `app/build/intermediates/merged_manifest/${variante}/process${variante === "release" ? "Release" : "Debug"}MainManifest/AndroidManifest.xml`), "utf8");
const proibido = manifesto.match(/com\.facebook[\w.]*|[\w.]*AD_ID|[\w.]*ADSERVICES\w*/g);
if (proibido) throw new Error(`Manifesto com rastreador: ${[...new Set(proibido)].join(", ")}`);
