import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }

const semCookie = await app.inject({ method: "GET", url: "/api/v1/auth/check" });
check("check sem cookie => 401", semCookie.statusCode === 401, semCookie.statusCode);

const ruim = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "errada" } });
check("login senha errada => 401", ruim.statusCode === 401, ruim.statusCode);

const ok = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: "angelo", senha: "142536" } });
check("login angelo => 200", ok.statusCode === 200, ok.statusCode);
const cookie = String(ok.headers["set-cookie"]).split(";")[0];

const check2 = await app.inject({ method: "GET", url: "/api/v1/auth/check", headers: { cookie } });
check("check com cookie => admin", check2.statusCode === 200 && (check2.json() as { admin: boolean }).admin === true);

const protegido = await app.inject({ method: "GET", url: "/api/v1/rotinas", headers: { cookie } });
check("rota protegida com cookie => 200", protegido.statusCode === 200, protegido.statusCode);
const semAuth = await app.inject({ method: "GET", url: "/api/v1/rotinas" });
check("rota protegida sem cookie => 401", semAuth.statusCode === 401, semAuth.statusCode);

// O router decodifica o caminho antes de casar a rota: "/%61pi/..." chega em /api/... e não pode escapar do gate.
for (const url of ["/%61pi/v1/push/vapid-public-key", "/ap%69/v1/rotinas"]) {
  const codificado = await app.inject({ method: "GET", url });
  check(`${url} sem cookie => 401`, codificado.statusCode === 401, codificado.statusCode);
}
const loginCodificado = await app.inject({ method: "POST", url: "/%61pi/v1/login", payload: { usuario: "angelo", senha: "errada" } });
check("login por caminho codificado continua aberto", (loginCodificado.json() as { error?: string }).error === "usuário ou senha incorretos", loginCodificado.json());

const logout = await app.inject({ method: "POST", url: "/api/v1/logout", headers: { cookie } });
check("logout => 204", logout.statusCode === 204, logout.statusCode);
const depois = await app.inject({ method: "GET", url: "/api/v1/auth/check", headers: { cookie } });
check("após logout, cookie inválido => 401", depois.statusCode === 401, depois.statusCode);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
