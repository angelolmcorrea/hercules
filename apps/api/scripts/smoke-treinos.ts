// Treinos: agrupam fichas, um só ativo por conta. Usa contas próprias, apagadas no fim.
import { ulid } from "ulid";
const { buildApp } = await import("../src/app.js");
const { pool } = await import("../src/db/pool.js");
const { config } = await import("../src/config.js");
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) throw new Error("smoke só roda em banco local");

const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, ok ? "" : extra ?? ""); if (!ok) falhas++; }
type Metodo = "GET" | "POST" | "PATCH" | "DELETE";
const t = Date.now();
async function chamar(method: Metodo, url: string, token?: string, payload?: object) {
  const r = await app.inject({ method, url: `/api/v1${url}`, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.statusCode, corpo: (r.body ? r.json() : null) as any };
}
const entrar = async (usuario: string, senha: string): Promise<string> => (await chamar("POST", "/login", undefined, { usuario, senha })).corpo.token;
const admin = await entrar("angelo", "142536");
for (const n of ["a", "b"]) await chamar("POST", "/usuarios", admin, { usuario: `tre_${n}_${t}`, senha: "12345678" });
const a = await entrar(`tre_a_${t}`, "12345678"), b = await entrar(`tre_b_${t}`, "12345678");
type T = { id: string; nome: string; ativo: boolean; fichas: { id: string; nome: string; treinoId: string }[] };
const treinos = async (tk = a): Promise<T[]> => (await chamar("GET", "/treinos", tk)).corpo;

try {
  check("sem login => 401", (await chamar("GET", "/treinos")).status === 401);
  check("conta criada pelo admin começa sem treinos", (await treinos()).length === 0);
  check("sem treino, lista de fichas vazia", (await chamar("GET", "/rotinas", a)).corpo.length === 0);

  // versão antiga do app: cria ficha sem dizer o treino, duas ao mesmo tempo
  const f1 = ulid(), f2 = ulid();
  const antigas = await Promise.all([f1, f2].map((id) => chamar("POST", "/rotinas", a, { id, nome: "Ficha antiga" })));
  check("ficha sem treinoId => 201", antigas.every((r) => r.status === 201), antigas);
  let lista = await treinos();
  check("nasce um só Treino 01 ativo com as duas", lista.length === 1 && lista[0]!.nome === "Treino 01" && lista[0]!.ativo && lista[0]!.fichas.length === 2, lista);
  const t1 = lista[0]!.id;

  const t2 = ulid();
  const criado = await chamar("POST", "/treinos", a, { id: t2 });
  check("segundo treino: Treino 02, inativo", criado.status === 201 && criado.corpo.nome === "Treino 02" && criado.corpo.ativo === false, criado);
  check("mesmo id de novo => 409", (await chamar("POST", "/treinos", a, { id: t2 })).status === 409);
  check("sem id => 400", (await chamar("POST", "/treinos", a, {})).status === 400);
  check("nome vazio => 400", (await chamar("POST", "/treinos", a, { id: ulid(), nome: "  " })).status === 400);
  const f3 = ulid();
  check("ficha no treino 2", (await chamar("POST", "/rotinas", a, { id: f3, nome: "Do dois", treinoId: t2 })).corpo?.treinoId === t2);
  check("treino inexistente => 404", (await chamar("POST", "/rotinas", a, { id: ulid(), nome: "x", treinoId: "nao-existe" })).status === 404);
  check("lista de fichas só traz as do ativo", (await chamar("GET", "/rotinas", a)).corpo.map((r: any) => r.id).sort().join() === [f1, f2].sort().join());
  check("ficha de treino inativo abre e pode ser treinada", (await chamar("GET", `/rotinas/${f3}`, a)).status === 200 && (await chamar("POST", "/sessoes", a, { id: ulid(), rotinaId: f3 })).status === 201);

  // ativar
  const dupla = await Promise.all([t1, t2, t1, t2].map((id) => chamar("POST", `/treinos/${id}/ativar`, a)));
  check("ativações ao mesmo tempo: todas 200 e um só ativo", dupla.every((r) => r.status === 200) && (await treinos()).filter((x) => x.ativo).length === 1, dupla);
  await chamar("POST", `/treinos/${t2}/ativar`, a);
  check("trocar o ativo muda a lista", (await chamar("GET", "/rotinas", a)).corpo.map((r: any) => r.id).join() === f3);
  check("trocar o ativo não mexe no treino em andamento", (await chamar("GET", "/sessao-ativa", a)).corpo?.rotinaId === f3);

  // renomear
  check("renomear", (await chamar("PATCH", `/treinos/${t1}`, a, { nome: " Férias " })).corpo?.nome === "Férias");
  check("renomear vazio => 400", (await chamar("PATCH", `/treinos/${t1}`, a, { nome: "" })).status === 400);

  // outra conta
  for (const [m, u, p] of [["PATCH", `/treinos/${t1}`, { nome: "x" }], ["POST", `/treinos/${t1}/ativar`, undefined], ["DELETE", `/treinos/${t1}`, undefined], ["POST", "/rotinas", { id: ulid(), nome: "x", treinoId: t1 }]] as const)
    check(`outra conta: ${m} ${u.replace(t1, ":id")} => 404`, (await chamar(m, u, b, p)).status === 404);
  check("outra conta não vê nada", (await treinos(b)).length === 0);

  // apagar
  const hist = await chamar("POST", "/sessoes/historico", a, { id: ulid(), rotinaId: f1, data: "2026-12-01T12:00:00.000Z" });
  check("treino passado registrado", hist.status === 201, hist);
  const recusa = await chamar("DELETE", `/treinos/${t2}`, a);
  check("apagar o ativo => 409", recusa.status === 409, recusa);
  check("apagar o inativo => 204", (await chamar("DELETE", `/treinos/${t1}`, a)).status === 204);
  check("as fichas dele somem", (await chamar("GET", `/rotinas/${f1}`, a)).status === 404 && (await treinos()).length === 1);
  check("o histórico fica", (await chamar("GET", "/sessoes", a)).corpo.length === 1);
  check("apagar de novo => 404", (await chamar("DELETE", `/treinos/${t1}`, a)).status === 404);
  check("nome não repete o de um apagado", (await chamar("POST", "/treinos", a, { id: ulid() })).corpo.nome === "Treino 03");
} finally {
  await pool!.query(`DELETE FROM usuarios WHERE usuario = ANY($1)`, [[`tre_a_${t}`, `tre_b_${t}`]]);
}
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
