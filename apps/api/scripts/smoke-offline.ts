// Smoke do fluxo GET /cargas-recentes.
// Cria rotina+exercício, registra treino histórico, atualiza peso de uma série,
// confere que cargas-recentes devolve o exercício com o peso registrado.
import { randomUUID } from "node:crypto";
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

// === PUT /sessoes/:id (sincronização idempotente) ===
const sid = randomUUID();
const serie = {
  id: randomUUID(),
  rotinaExercicioId: reid,
  exercicioId: exId,
  exercicioNome: "x",
  posicaoEx: 0,
  numSerie: 1,
  repsAlvo: "8",
  peso: 60,
};
const put1 = await app.inject({ method: "PUT", url: `/api/v1/sessoes/${sid}`, headers: { cookie }, payload: { rotinaId: rid, rotinaNome: "Smoke Offline", series: [serie] } });
check("PUT /sessoes/:id => 200", put1.statusCode === 200, put1.statusCode);
const s1 = put1.json() as { id: string; exercicios: { series: { id: string; peso: number | null }[] }[] };
check("sessão sincronizada usa o id enviado", s1.id === sid, s1.id);
check("série usa o id e a carga enviados", s1.exercicios[0]?.series[0]?.id === serie.id && s1.exercicios[0]?.series[0]?.peso === 60);
const put2 = await app.inject({ method: "PUT", url: `/api/v1/sessoes/${sid}`, headers: { cookie }, payload: { rotinaId: rid, rotinaNome: "Smoke Offline", series: [serie] } });
check("2º PUT => 200 (idempotente)", put2.statusCode === 200, put2.statusCode);
const s2 = put2.json() as { exercicios: { series: unknown[] }[] };
check("2º PUT não duplica séries", s2.exercicios[0]?.series.length === 1, s2.exercicios[0]?.series.length);
// Limpa a sessão offline criada pelo PUT
await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sid}`, headers: { cookie } });

// === POST /sessoes/:id/series (adicionar série) ===
const sAtivaId = randomUUID();
await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: sAtivaId, rotinaId: rid } });
const antes = (await app.inject({ method: "GET", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } })).json() as { exercicios: { series: unknown[] }[] };
const nSeriesAntes = antes.exercicios[0]!.series.length;
const fichaAntes = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: { id: string; seriesAlvo: number | null }[] };
const alvoAntes = fichaAntes.exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;

const novaId = randomUUID();
const add = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sAtivaId}/series`, headers: { cookie }, payload: { serieId: novaId, rotinaExercicioId: reid, exercicioId: exId, exercicioNome: "x", repsAlvo: "10", peso: 70 } });
check("adicionar série => 200", add.statusCode === 200, add.statusCode);
const dep = add.json() as { exercicios: { series: { id: string }[] }[] };
check("série adicionada à sessão", dep.exercicios[0]!.series.length === nSeriesAntes + 1, dep.exercicios[0]!.series.length);
check("série usa o id enviado", dep.exercicios[0]!.series.some((s) => s.id === novaId));
const fichaDep = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: { id: string; seriesAlvo: number | null }[] };
const alvoDep = fichaDep.exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("series_alvo incrementado", (alvoDep ?? 0) === (alvoAntes ?? 3) + 1, `${alvoAntes} -> ${alvoDep}`);

const add2 = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sAtivaId}/series`, headers: { cookie }, payload: { serieId: novaId, rotinaExercicioId: reid, exercicioId: exId, exercicioNome: "x", repsAlvo: "10", peso: 70 } });
const dep2 = add2.json() as { exercicios: { series: unknown[] }[] };
check("2º add não duplica", dep2.exercicios[0]!.series.length === nSeriesAntes + 1, dep2.exercicios[0]!.series.length);
const alvo2 = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("2º add não re-incrementa", (alvo2 ?? 0) === (alvoDep ?? 0), `${alvoDep} -> ${alvo2}`);

// === DELETE /sessoes/:id/series/:serieId (remover série) ===
const alvoAntesRem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
const countAntesRem = ((await app.inject({ method: "GET", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } })).json() as { exercicios: { series: unknown[] }[] }).exercicios[0]!.series.length;
const rem = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}/series/${novaId}`, headers: { cookie } });
check("remover série => 200", rem.statusCode === 200, rem.statusCode);
const remJson = rem.json() as { exercicios: { series: { id: string; numSerie: number }[] }[] };
check("série removida da sessão", remJson.exercicios[0]!.series.some((s) => s.id === novaId) === false);
check("count voltou", remJson.exercicios[0]!.series.length === countAntesRem - 1, remJson.exercicios[0]!.series.length);
check("num_serie renumerado 1..n", remJson.exercicios[0]!.series.every((s, i) => s.numSerie === i + 1));
const alvoDepRem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("series_alvo decrementado", (alvoDepRem ?? 0) === (alvoAntesRem ?? 1) - 1, `${alvoAntesRem} -> ${alvoDepRem}`);
const rem2 = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}/series/${novaId}`, headers: { cookie } });
check("2ª remoção => 200 (idempotente)", rem2.statusCode === 200, rem2.statusCode);
const alvo2Rem = (((await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json()) as { exercicios: { id: string; seriesAlvo: number | null }[] }).exercicios.find((e) => e.id === reid)?.seriesAlvo ?? null;
check("2ª remoção não re-decrementa", (alvo2Rem ?? 0) === (alvoDepRem ?? 0), `${alvoDepRem} -> ${alvo2Rem}`);

await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sAtivaId}`, headers: { cookie } });

// Limpeza
await pool!.query("DELETE FROM sessoes WHERE id = $1", [hid]);
await pool!.query("DELETE FROM rotinas WHERE id = $1", [rid]);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
