// Smoke do CRUD de rotinas + exercício próprio. EXIGE o catálogo seedado.
import { randomUUID } from "node:crypto";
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
check("vínculo tem seriesAlvo (default 3) + exercicio embutido", detJson.exercicios[0]?.seriesAlvo === 3 && !!detJson.exercicios[0]?.exercicio?.nome);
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

// --- Fatia: prescrição por série ---
{
  const exId = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } }).then((r) => (r.json() as Array<{ id: string }>)[0]!.id));
  const rotId = randomUUID();
  await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rotId, nome: "Smoke Séries" } });
  const vincId = randomUUID();
  const add = await app.inject({
    method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie },
    payload: { id: vincId, exercicioId: exId, posicao: 0, series: [{ repsAlvo: "12", pesoAlvo: 20 }, { repsAlvo: "10", pesoAlvo: 25 }] },
  });
  check("add exercício com séries => 201", add.statusCode === 201, add.statusCode);

  const det1 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ series: Array<{ numSerie: number; repsAlvo: string | null; pesoAlvo: number | null }> }> };
  const s1 = det1.exercicios[0]!.series;
  check("leu 2 séries na ordem", s1.length === 2 && s1[0]!.numSerie === 1 && s1[1]!.numSerie === 2, s1);
  check("série 2: reps 10 peso 25", s1[1]!.repsAlvo === "10" && s1[1]!.pesoAlvo === 25, s1[1]);

  const patch = await app.inject({
    method: "PATCH", url: `/api/v1/rotina-exercicios/${vincId}`, headers: { cookie },
    payload: { series: [{ repsAlvo: "8", pesoAlvo: 30 }] },
  });
  check("patch full-replace => 204", patch.statusCode === 204, patch.statusCode);
  const det2 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ seriesAlvo: number | null; series: Array<{ numSerie: number; repsAlvo: string | null }> }> };
  const s2 = det2.exercicios[0]!.series;
  check("após replace: 1 série, reps 8, series_alvo=1", s2.length === 1 && s2[0]!.repsAlvo === "8" && det2.exercicios[0]!.seriesAlvo === 1, { s2, seriesAlvo: det2.exercicios[0]!.seriesAlvo });

  const sInvalid = await app.inject({ method: "PATCH", url: `/api/v1/rotina-exercicios/${vincId}`, headers: { cookie }, payload: { series: [] } });
  check("series vazio => 400", sInvalid.statusCode === 400, sInvalid.statusCode);

  await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } });
}

// --- Fatia: reordenar exercícios da ficha ---
{
  const cat = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as Array<{ id: string }>;
  const ex1 = cat[0]!.id, ex2 = cat[1]!.id;
  const rotId = randomUUID();
  await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rotId, nome: "Smoke Ordem" } });
  const v1 = randomUUID(), v2 = randomUUID();
  await app.inject({ method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie }, payload: { id: v1, exercicioId: ex1, posicao: 0 } });
  await app.inject({ method: "POST", url: `/api/v1/rotinas/${rotId}/exercicios`, headers: { cookie }, payload: { id: v2, exercicioId: ex2, posicao: 1 } });

  const r1 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ id: string }> };
  check("ordem inicial: v1, v2", r1.exercicios[0]!.id === v1 && r1.exercicios[1]!.id === v2, r1.exercicios.map((e) => e.id));

  const reord = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rotId}/ordem`, headers: { cookie }, payload: { ordem: [v2, v1] } });
  check("reordenar => 204", reord.statusCode === 204, reord.statusCode);
  const r2 = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } })).json() as { exercicios: Array<{ id: string }> };
  check("ordem após reordenar: v2, v1", r2.exercicios[0]!.id === v2 && r2.exercicios[1]!.id === v1, r2.exercicios.map((e) => e.id));

  const ruim = await app.inject({ method: "PATCH", url: `/api/v1/rotinas/${rotId}/ordem`, headers: { cookie }, payload: { ordem: [v1] } });
  check("ordem incompleta => 404", ruim.statusCode === 404, ruim.statusCode);

  await app.inject({ method: "DELETE", url: `/api/v1/rotinas/${rotId}`, headers: { cookie } });
}

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
