// Smoke do fluxo GET /cargas-recentes.
// Cria rotina+exercício, registra treino histórico, atualiza peso de uma série,
// confere que cargas-recentes devolve o exercício com o peso registrado.
import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";

const app = buildApp();
await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }

async function login(): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
  return String(r.headers["set-cookie"]).split(";")[0]!;
}
const cookie = await login();

const t = Date.now();
const rid = `smk_off_rot_${t}`, reid = `smk_off_re_${t}`, hid = `smk_off_hist_${t}`;
const cat = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as Array<{ id: string }>;
const exId = cat[0]!.id;

// Criar rotina e adicionar exercício (mesmo padrão do smoke-sessao)
await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rid, nome: "Smoke Offline" } });
await app.inject({ method: "POST", url: `/api/v1/rotinas/${rid}/exercicios`, headers: { cookie }, payload: { id: reid, exercicioId: exId, seriesAlvo: 2, repsAlvo: "10", posicao: 0 } });

// Registrar treino histórico (cria sessão concluída com séries)
const dataPassada = "2026-01-20T10:00:00.000Z";
const cri = await app.inject({ method: "POST", url: "/api/v1/sessoes/historico", headers: { cookie }, payload: { id: hid, rotinaId: rid, data: dataPassada } });
check("criar treino no histórico => 201", cri.statusCode === 201, cri.statusCode);
const histSess = cri.json() as { exercicios: Array<{ series: Array<{ id: string }> }> };
const serieId = histSess.exercicios[0]?.series[0]?.id;
check("histórico tem série", !!serieId, serieId);

// Atualizar peso da série para 55 (o que cargas-recentes deve retornar)
const pat = await app.inject({ method: "PATCH", url: `/api/v1/series/${serieId}`, headers: { cookie }, payload: { peso: 55, reps: 10, concluida: true } });
check("PATCH série => 204", pat.statusCode === 204, pat.statusCode);

// === GET /cargas-recentes ===
const cr = await app.inject({ method: "GET", url: "/api/v1/cargas-recentes", headers: { cookie } });
check("cargas-recentes => 200", cr.statusCode === 200, cr.statusCode);
const mapa = cr.json() as Record<string, number[]>;
check("cargas-recentes traz o exercício com a carga registrada", (mapa[exId]?.[0] ?? 0) === 55, mapa[exId]);

// Limpeza
await pool!.query("DELETE FROM sessoes WHERE id = $1", [hid]);
await pool!.query("DELETE FROM rotinas WHERE id = $1", [rid]);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
