import { buildApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import * as restDb from "../src/db/rest.js";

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
const idSched = `smk_d_${t}`;
const idDue = `smk_due_${t}`;

const sch = await app.inject({ method: "POST", url: "/api/v1/rest/schedule", headers: { cookie }, payload: { id: idSched, atrasoSeg: 120, titulo: "Descanso", corpo: "Próxima série" } });
check("schedule => 201", sch.statusCode === 201, sch.statusCode);
const ruim = await app.inject({ method: "POST", url: "/api/v1/rest/schedule", headers: { cookie }, payload: { id: "x" } });
check("schedule sem atrasoSeg => 400", ruim.statusCode === 400, ruim.statusCode);

const can = await app.inject({ method: "DELETE", url: `/api/v1/rest/${idSched}`, headers: { cookie } });
check("cancel => 204", can.statusCode === 204, can.statusCode);
const { rows: aposCancel } = await pool!.query("SELECT 1 FROM pushes_agendados WHERE id = $1", [idSched]);
check("cancelado some da tabela", aposCancel.length === 0);

await restDb.agendar("usr-angelo", idDue, 0, "Descanso", "Vencido");
const n = await restDb.enviarVencidos();
check("enviarVencidos processa 1+", n >= 1, n);
const { rows: marcado } = await pool!.query<{ enviado: boolean }>("SELECT enviado FROM pushes_agendados WHERE id = $1", [idDue]);
check("vencido marcado enviado", marcado[0]?.enviado === true);
const n2 = await restDb.enviarVencidos();
check("não re-dispara o já enviado", n2 === 0, n2);

await pool!.query("DELETE FROM pushes_agendados WHERE id LIKE 'smk_%'");
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
