// Smoke do fluxo de corrida: iniciar -> ativa -> concluir (recalcula dist/pace) ->
// detalhe com pontos -> listar -> remover. Valida que gap entre segmentos nao infla a distancia.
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
const cid = `smk_run_${t}`;

const ini = await app.inject({ method: "POST", url: "/api/v1/corridas", headers: { cookie }, payload: { id: cid } });
check("iniciar corrida => 201", ini.statusCode === 201, ini.statusCode);
check("corrida nasce em_andamento", (ini.json() as { status: string }).status === "em_andamento");

// iniciar de novo retoma a mesma (single-user, indice unico)
const ini2 = await app.inject({ method: "POST", url: "/api/v1/corridas", headers: { cookie }, payload: { id: `outra_${t}` } });
check("iniciar de novo retoma a ativa", (ini2.json() as { id: string }).id === cid);

const ativa = await app.inject({ method: "GET", url: "/api/v1/corrida-ativa", headers: { cookie } });
check("corrida-ativa => a nossa", ativa.statusCode === 200 && (ativa.json() as { id: string }).id === cid);

// ~111m por 0.001 grau de latitude. 2 passos no seg 0 + salto grande no seg 1 (nao conta).
const pontos = [
  { seq: 0, segmento: 0, lat: 0, lng: 0, tMs: 0 },
  { seq: 1, segmento: 0, lat: 0.001, lng: 0, tMs: 60000 },
  { seq: 2, segmento: 0, lat: 0.002, lng: 0, tMs: 120000 },
  { seq: 3, segmento: 1, lat: 0.5, lng: 0, tMs: 130000 }, // gap (tela bloqueada): salto nao conta
  { seq: 4, segmento: 1, lat: 0.501, lng: 0, tMs: 190000 },
];
const conc = await app.inject({ method: "POST", url: `/api/v1/corridas/${cid}/concluir`, headers: { cookie }, payload: { duracaoSeg: 190, pontos } });
check("concluir => 200", conc.statusCode === 200, conc.statusCode);
const c = conc.json() as { status: string; distanciaM: number; paceSegKm: number | null };
check("concluida", c.status === "concluida", c.status);
// 3 passos de ~111m (seg0: 2 passos; seg1: 1 passo), salto do gap NAO somado => ~333m
check("distancia ignora o gap (~333m, < 1km)", c.distanciaM > 300 && c.distanciaM < 360, c.distanciaM);
check("pace calculado (s/km)", typeof c.paceSegKm === "number" && c.paceSegKm! > 0, c.paceSegKm);

const det = await app.inject({ method: "GET", url: `/api/v1/corridas/${cid}`, headers: { cookie } });
const dJson = det.json() as { pontos: unknown[] };
check("detalhe traz os 5 pontos", dJson.pontos.length === 5, dJson.pontos.length);

const lista = await app.inject({ method: "GET", url: "/api/v1/corridas", headers: { cookie } });
check("listar concluidas inclui a corrida", (lista.json() as Array<{ id: string }>).some((x) => x.id === cid));

const rem = await app.inject({ method: "DELETE", url: `/api/v1/corridas/${cid}`, headers: { cookie } });
check("remover => 204", rem.statusCode === 204, rem.statusCode);
const semCorrida = (await app.inject({ method: "GET", url: "/api/v1/corridas", headers: { cookie } })).json() as Array<{ id: string }>;
check("sumiu da lista", !semCorrida.some((x) => x.id === cid));

// Corrida manual (esteira): 5km em 30min => pace 6:00 (360 s/km).
const mid = `smk_run_man_${t}`;
const man = await app.inject({ method: "POST", url: "/api/v1/corridas/manual", headers: { cookie }, payload: { id: mid, distanciaM: 5000, duracaoSeg: 1800, data: "2026-02-10T12:00:00.000Z" } });
check("criar manual => 201", man.statusCode === 201, man.statusCode);
const mc = man.json() as { status: string; distanciaM: number; paceSegKm: number | null };
check("manual concluida + distancia 5000 + pace 360", mc.status === "concluida" && mc.distanciaM === 5000 && mc.paceSegKm === 360, mc);
const manInval = await app.inject({ method: "POST", url: "/api/v1/corridas/manual", headers: { cookie }, payload: { id: `x_${t}`, distanciaM: 0, duracaoSeg: 100, data: "2026-02-10T12:00:00.000Z" } });
check("manual distancia 0 => 400", manInval.statusCode === 400, manInval.statusCode);

await pool!.query("DELETE FROM corridas WHERE id IN ($1, $2)", [cid, mid]);
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
