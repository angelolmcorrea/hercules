// Smoke do catálogo. EXIGE o seed rodado (seed:exercicios) no hercules_dev.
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

const lista = await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } });
check("lista => 200", lista.statusCode === 200, lista.statusCode);
const arr = lista.json() as Array<{ id: string; nome: string; demoImagens: string[] }>;
check("catálogo populado (>100)", Array.isArray(arr) && arr.length > 100, arr.length);
check("item tem id e nome", !!arr[0]?.id && !!arr[0]?.nome);
check("item tem demoImagens", Array.isArray(arr[0]?.demoImagens));

const busca = await app.inject({ method: "GET", url: "/api/v1/exercicios?q=supino", headers: { cookie } });
const arrB = busca.json() as unknown[];
check("busca 'supino' retorna itens", Array.isArray(arrB) && arrB.length > 0, arrB.length);

const um = await app.inject({ method: "GET", url: `/api/v1/exercicios/${arr[0]!.id}`, headers: { cookie } });
check("GET por id => 200", um.statusCode === 200, um.statusCode);
const nf = await app.inject({ method: "GET", url: "/api/v1/exercicios/__inexistente__", headers: { cookie } });
check("id inexistente => 404", nf.statusCode === 404, nf.statusCode);

// Busca ignora acento/cedilha: com e sem acento devem dar o mesmo resultado.
const comAcento = (await app.inject({ method: "GET", url: "/api/v1/exercicios?q=tr%C3%ADceps", headers: { cookie } })).json() as unknown[];
const semAcento = (await app.inject({ method: "GET", url: "/api/v1/exercicios?q=triceps", headers: { cookie } })).json() as unknown[];
check("'tríceps' retorna itens (catálogo tem)", Array.isArray(comAcento) && comAcento.length > 0, comAcento.length);
check("busca acento-insensível: 'triceps' == 'tríceps'", semAcento.length === comAcento.length && semAcento.length > 0, { semAcento: semAcento.length, comAcento: comAcento.length });

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
