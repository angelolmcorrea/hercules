import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { ulid } from "ulid";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }
async function login(u: string, s: string) { const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: u, senha: s } }); return String(r.headers["set-cookie"]).split(";")[0]!; }
const t = Date.now();
const admin = await login("angelo", "142536");
await app.inject({ method: "POST", url: "/api/v1/usuarios", headers: { cookie: admin }, payload: { usuario: `iso_${t}`, senha: "12345678" } });
const b = await login(`iso_${t}`, "12345678");
const rid = ulid();
await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie: admin }, payload: { id: rid, nome: "Privada do A" } });
const listaB = (await app.inject({ method: "GET", url: "/api/v1/rotinas", headers: { cookie: b } })).json() as Array<{ id: string }>;
check("B não vê rotina de A na lista", !listaB.some((r) => r.id === rid));
const getB = await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie: b } });
check("B não acessa rotina de A por id => 404", getB.statusCode === 404, getB.statusCode);
const treinosB = (await app.inject({ method: "GET", url: "/api/v1/treinos", headers: { cookie: b } })).json() as unknown[];
check("B não vê treinos de A", treinosB.length === 0, treinosB.length);
const exA = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie: admin } })).json() as unknown[];
const exB = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie: b } })).json() as unknown[];
check("catálogo visível aos dois", exA.length > 0 && exB.length > 0 && exA.length === exB.length, `${exA.length}/${exB.length}`);
await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rid}`, headers: { cookie: admin } });
await pool!.query("DELETE FROM usuarios WHERE usuario = $1", [`iso_${t}`]);
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
