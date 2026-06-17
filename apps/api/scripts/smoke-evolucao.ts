// Smoke da Evolução (fatia 6). Insere uma sessão concluída + séries via pool,
// chama GET /exercicios/:id/evolucao e valida pr/pontos. Limpa no fim.
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

const app = buildApp();
await app.ready();

let falhas = 0;
function check(nome: string, ok: boolean, extra?: unknown): void {
  console.log(`${ok ? "OK   " : "FALHA"} ${nome}`, extra ?? "");
  if (!ok) falhas++;
}

async function login(): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
  return String(r.headers["set-cookie"]).split(";")[0]!;
}

const cookie = await login();
const pg = pool!;

// usuario_id do angelo + um exercicio_id válido do catálogo
const { rows: urows } = await pg.query<{ id: string }>("SELECT id FROM usuarios WHERE usuario = 'angelo'");
const usuarioId = urows[0]!.id;
const { rows: exrows } = await pg.query<{ id: string }>("SELECT id FROM exercicios LIMIT 1");
const exId = exrows[0]!.id;

const SESSAO = "smoke-evol-sessao";
async function limpar(): Promise<void> {
  await pg.query("DELETE FROM sessoes WHERE id = $1", [SESSAO]); // cascata apaga as séries
}

await limpar();
await pg.query(
  `INSERT INTO sessoes (id, usuario_id, rotina_nome, status, iniciada_em, concluida_em)
   VALUES ($1, $2, 'Smoke Evolução', 'concluida', now(), now())`,
  [SESSAO, usuarioId],
);
// 2 séries de trabalho (100x5 e 80x10) + 1 aquecimento de carga maior (200x3, deve ser ignorado)
await pg.query(
  `INSERT INTO series_registradas (id, sessao_id, exercicio_id, exercicio_nome, num_serie, reps, peso, aquecimento, concluida)
   VALUES
     ('smoke-evol-1', $1, $2, 'X', 1, 5, 100, false, true),
     ('smoke-evol-2', $1, $2, 'X', 2, 10, 80, false, true),
     ('smoke-evol-3', $1, $2, 'X', 3, 3, 200, true, true)`,
  [SESSAO, exId],
);

const r = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao?periodo=tudo`, headers: { cookie } });
check("evolucao => 200", r.statusCode === 200, r.statusCode);
const body = r.json() as { pr: { peso: number; reps: number } | null; pontos: Array<{ cargaMax: number; volume: number; um_rm: number }> };

const ponto = body.pontos.find((p) => p.cargaMax === 100 && p.volume === 1300);
check("1 ponto com cargaMax=100 e volume=1300 (aquecimento ignorado)", !!ponto, body.pontos);
check("um_rm ~= 116.67 (maior Epley = 100x5)", !!ponto && Math.abs(ponto.um_rm - 100 * (1 + 5 / 30)) < 0.01, ponto?.um_rm);
check("PR carga=100 reps=5 (ignora aquecimento 200)", body.pr?.peso === 100 && body.pr?.reps === 5, body.pr);

const r1m = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao?periodo=1m`, headers: { cookie } });
const body1m = r1m.json() as { pontos: unknown[] };
check("periodo=1m inclui a sessão recente", Array.isArray(body1m.pontos) && body1m.pontos.length >= 1, body1m.pontos.length);

const semAuth = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/evolucao` });
check("sem auth => 401", semAuth.statusCode === 401, semAuth.statusCode);

await limpar();
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pg.end();
process.exit(falhas === 0 ? 0 : 1);
