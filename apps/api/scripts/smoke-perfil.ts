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

const g0 = await app.inject({ method: "GET", url: "/api/v1/perfil", headers: { cookie } });
check("GET perfil => 200", g0.statusCode === 200, g0.statusCode);

const put = await app.inject({ method: "PUT", url: "/api/v1/perfil", headers: { cookie }, payload: { pesoKg: 82.5, alturaCm: 178, objetivo: "ganhar_massa" } });
check("PUT perfil => 200", put.statusCode === 200, put.statusCode);
const pj = put.json() as { pesoKg: number; alturaCm: number; objetivo: string };
check("PUT reflete os dados", pj.pesoKg === 82.5 && pj.alturaCm === 178 && pj.objetivo === "ganhar_massa");

const g1 = (await app.inject({ method: "GET", url: "/api/v1/perfil", headers: { cookie } })).json() as { pesoKg: number };
check("GET persistiu", g1.pesoKg === 82.5);

const ep = `https://smoke.test/perfil_${Date.now()}`;
await app.inject({ method: "POST", url: "/api/v1/push/subscribe", headers: { cookie }, payload: { endpoint: ep, keys: { p256dh: "x", auth: "y" } } });
const uns = await app.inject({ method: "POST", url: "/api/v1/push/unsubscribe", headers: { cookie }, payload: { endpoint: ep } });
check("unsubscribe => 204", uns.statusCode === 204, uns.statusCode);
const { rows } = await pool!.query("SELECT 1 FROM push_subscriptions WHERE endpoint = $1", [ep]);
check("inscrição removida", rows.length === 0);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
