// Smoke do CRUD de rotinas + exercício próprio. EXIGE o catálogo seedado.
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

const rid = `smoke_rot_${Date.now()}`;
const reid = `smoke_re_${Date.now()}`;
const exid = `smoke_ex_${Date.now()}`;

const cat = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as Array<{ id: string }>;
const exemploId = cat[0]!.id;

const novoEx = await app.inject({ method: "POST", url: "/api/v1/exercicios", headers: { cookie }, payload: { id: exid, nome: "Smoke Próprio", grupoMuscular: "teste", descansoPadraoSeg: 60 } });
check("criar exercício próprio => 201", novoEx.statusCode === 201, novoEx.statusCode);
check("exercício próprio origem 'proprio'", novoEx.json().origem === "proprio");

const novaRot = await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rid, nome: "Smoke Treino A" } });
check("criar rotina => 201", novaRot.statusCode === 201, novaRot.statusCode);

const add = await app.inject({ method: "POST", url: `/api/v1/rotinas/${rid}/exercicios`, headers: { cookie }, payload: { id: reid, exercicioId: exemploId, seriesAlvo: 4, repsAlvo: "8-12", descansoSeg: 90, posicao: 0 } });
check("adicionar exercício => 201", add.statusCode === 201, add.statusCode);

const det = await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } });
check("detalhe => 200", det.statusCode === 200, det.statusCode);
const detJson = det.json() as { exercicios: Array<{ id: string; seriesAlvo: number; repsAlvo: string; exercicio: { nome: string } }> };
check("detalhe com 1 exercício", detJson.exercicios.length === 1, detJson.exercicios.length);
check("vínculo tem seriesAlvo + exercicio embutido", detJson.exercicios[0]?.seriesAlvo === 4 && !!detJson.exercicios[0]?.exercicio?.nome);
check("repsAlvo de faixa normaliza pro maior (8-12 => 12)", detJson.exercicios[0]?.repsAlvo === "12", detJson.exercicios[0]?.repsAlvo);

const patch = await app.inject({ method: "PATCH", url: `/api/v1/rotina-exercicios/${reid}`, headers: { cookie }, payload: { seriesAlvo: 3, repsAlvo: "10", descansoSeg: 60, posicao: 0 } });
check("editar vínculo => 204", patch.statusCode === 204, patch.statusCode);

const ren = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rid}`, headers: { cookie }, payload: { nome: "Smoke Treino A2" } });
check("renomear rotina => 200", ren.statusCode === 200 && ren.json().nome === "Smoke Treino A2");

const dias = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rid}`, headers: { cookie }, payload: { diasSemana: [1, 3, 5] } });
check("definir diasSemana => 200 com [1,3,5]", dias.statusCode === 200 && JSON.stringify((dias.json() as { diasSemana: number[] }).diasSemana) === "[1,3,5]", dias.json().diasSemana);
const diasInval = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rid}`, headers: { cookie }, payload: { diasSemana: [7] } });
check("diasSemana inválido (7) => 400", diasInval.statusCode === 400, diasInval.statusCode);

const delV = await app.inject({ method: "DELETE", url: `/api/v1/rotina-exercicios/${reid}`, headers: { cookie } });
check("remover vínculo => 204", delV.statusCode === 204, delV.statusCode);

const delR = await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rid}`, headers: { cookie } });
check("soft-delete rotina => 204", delR.statusCode === 204, delR.statusCode);
const sumiu = await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } });
check("rotina deletada => 404", sumiu.statusCode === 404, sumiu.statusCode);

await pool!.query("DELETE FROM exercicios WHERE id = $1", [exid]);
await pool!.query("DELETE FROM rotinas WHERE id = $1", [rid]);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
