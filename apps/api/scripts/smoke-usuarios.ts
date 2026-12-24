import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, extra ?? ""); if (!ok) falhas++; }
const t = Date.now();
const nome = `teste_${t}`;
async function login(usuario: string, senha: string): Promise<string> {
  const r = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario, senha } });
  return String(r.headers["set-cookie"]).split(";")[0]!;
}
const adm = await login("angelo", "142536");

const semAuth = await app.inject({ method: "GET", url: "/api/v1/usuarios" });
check("listar sem auth => 401", semAuth.statusCode === 401, semAuth.statusCode);

const criar = await app.inject({ method: "POST", url: "/api/v1/usuarios", headers: { cookie: adm }, payload: { usuario: nome, senha: "12345678" } });
check("admin cria usuário => 201", criar.statusCode === 201, criar.statusCode);
const novoId = (criar.json() as { id: string }).id;

const logaNovo = await app.inject({ method: "POST", url: "/api/v1/login", payload: { usuario: nome, senha: "12345678" } });
check("novo usuário loga", logaNovo.statusCode === 200, logaNovo.statusCode);
const cookieNovo = String(logaNovo.headers["set-cookie"]).split(";")[0]!;

const naoAdmin = await app.inject({ method: "GET", url: "/api/v1/usuarios", headers: { cookie: cookieNovo } });
check("usuário comum não lista usuários => 403", naoAdmin.statusCode === 403, naoAdmin.statusCode);

const autoDel = await app.inject({ method: "DELETE", url: `/api/v1/usuarios/usr-angelo`, headers: { cookie: adm } });
check("admin não exclui a si mesmo => 422", autoDel.statusCode === 422, autoDel.statusCode);

const del = await app.inject({ method: "DELETE", url: `/api/v1/usuarios/${novoId}`, headers: { cookie: adm } });
check("admin exclui o usuário => 204", del.statusCode === 204, del.statusCode);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
