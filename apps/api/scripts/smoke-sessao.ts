// Smoke do fluxo de sessão. EXIGE catálogo seedado. Cria rotina+exercício, inicia
// sessão (gera séries), registra peso/reps/rpe, conclui, confere histórico e "última vez".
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
const rid = `smk_rot_${t}`, reid = `smk_re_${t}`, sid = `smk_ses_${t}`;
const cat = (await app.inject({ method: "GET", url: "/api/v1/exercicios", headers: { cookie } })).json() as Array<{ id: string }>;
const exId = cat[0]!.id;

// Teto de 12 séries (igual ao editor): adicionar série pela execução não empurra a prescrição além de 12.
// Isolado, com rotina/sessão próprias (o índice único só permite 1 sessão em andamento), derrubadas ao fim.
{
  const ridC = `smk_cap_rot_${t}`, reidC = `smk_cap_re_${t}`, sidC = `smk_cap_ses_${t}`;
  await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: ridC, nome: "Cap" } });
  await app.inject({ method: "POST", url: `/api/v1/rotinas/${ridC}/exercicios`, headers: { cookie }, payload: { id: reidC, exercicioId: exId, seriesAlvo: 3, repsAlvo: "10", posicao: 0 } });
  await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: sidC, rotinaId: ridC } }); // montado com 3 séries
  let ultimoCap: Awaited<ReturnType<typeof app.inject>> | undefined;
  for (let k = 0; k < 10; k++) { // 3 montadas + 9 adds = 12; a 10ª (13ª série) tem que ser capada
    ultimoCap = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sidC}/series`, headers: { cookie }, payload: { serieId: `smk_caps_${t}_${k}`, rotinaExercicioId: reidC, exercicioId: exId, exercicioNome: "X", repsAlvo: "10", peso: null } });
  }
  const fC = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${ridC}`, headers: { cookie } })).json() as { exercicios: Array<{ seriesAlvo: number | null; series: unknown[] }> };
  check("ficha capa em 12 séries (não passa do teto)", fC.exercicios[0]?.series.length === 12 && fC.exercicios[0]?.seriesAlvo === 12, { n: fC.exercicios[0]?.series.length, alvo: fC.exercicios[0]?.seriesAlvo });
  const sC = ultimoCap!.json() as { exercicios: Array<{ series: unknown[] }> };
  check("execução também capa em 12 séries", sC.exercicios[0]?.series.length === 12, sC.exercicios[0]?.series.length);
  await pool!.query("DELETE FROM sessoes WHERE id = $1", [sidC]);
  await pool!.query("DELETE FROM rotinas WHERE id = $1", [ridC]);
}

await app.inject({ method: "POST", url: "/api/v1/rotinas", headers: { cookie }, payload: { id: rid, nome: "Smoke Sessão" } });
await app.inject({ method: "POST", url: `/api/v1/rotinas/${rid}/exercicios`, headers: { cookie }, payload: { id: reid, exercicioId: exId, seriesAlvo: 3, repsAlvo: "10", posicao: 0 } });

const ini = await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: sid, rotinaId: rid } });
check("iniciar sessão => 201", ini.statusCode === 201, ini.statusCode);
const sess = ini.json() as { id: string; exercicios: Array<{ series: Array<{ id: string; numSerie: number }> }> };
check("gerou 1 exercício", sess.exercicios.length === 1, sess.exercicios.length);
check("gerou 3 séries (series_alvo)", sess.exercicios[0]?.series.length === 3, sess.exercicios[0]?.series.length);

const s1 = sess.exercicios[0]!.series[0]!;
const pat = await app.inject({ method: "PATCH", url: `/api/v1/series/${s1.id}`, headers: { cookie }, payload: { peso: 50, reps: 10, rpe: 8, concluida: true } });
check("registrar série => 204", pat.statusCode === 204, pat.statusCode);

// Parte B: registrar o peso atualiza o peso_alvo (top set) da ficha.
const rotDet = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: Array<{ pesoAlvo: number | null }> };
check("peso_alvo da ficha virou 50 (top set)", rotDet.exercicios[0]?.pesoAlvo === 50, rotDet.exercicios[0]?.pesoAlvo);

// Parte B1: a ficha aprende a carga POR SÉRIE (k-ésima de trabalho -> k-ésima da prescrição).
const s2reg = sess.exercicios[0]!.series[1]!;
await app.inject({ method: "PATCH", url: `/api/v1/series/${s2reg.id}`, headers: { cookie }, payload: { peso: 55, reps: 9, concluida: true } });
const fSerie = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: Array<{ series: Array<{ pesoAlvo: number | null }> }> };
check("prescrição aprendeu por série: s1=50, s2=55", fSerie.exercicios[0]?.series[0]?.pesoAlvo === 50 && fSerie.exercicios[0]?.series[1]?.pesoAlvo === 55, fSerie.exercicios[0]?.series.map((x) => x.pesoAlvo));

// Parte B2: adicionar/remover série na execução sincroniza a prescrição da ficha.
const nsId = `smk_ns_${t}`;
const addS = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sid}/series`, headers: { cookie }, payload: { serieId: nsId, rotinaExercicioId: reid, exercicioId: exId, exercicioNome: "X", repsAlvo: "8", peso: 60 } });
check("adicionar série => 200", addS.statusCode === 200, addS.statusCode);
const fAdd = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: Array<{ seriesAlvo: number | null; series: Array<{ repsAlvo: string | null; pesoAlvo: number | null }> }> };
check("ficha ganhou a 4ª série (sincronizado)", fAdd.exercicios[0]?.series.length === 4 && fAdd.exercicios[0]?.seriesAlvo === 4, { n: fAdd.exercicios[0]?.series.length, alvo: fAdd.exercicios[0]?.seriesAlvo });
check("4ª série da ficha: reps 8 / peso 60", fAdd.exercicios[0]?.series[3]?.repsAlvo === "8" && fAdd.exercicios[0]?.series[3]?.pesoAlvo === 60, fAdd.exercicios[0]?.series[3]);
const delS = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sid}/series/${nsId}`, headers: { cookie } });
check("remover série => 200", delS.statusCode === 200, delS.statusCode);
const fDel = (await app.inject({ method: "GET", url: `/api/v1/rotinas/${rid}`, headers: { cookie } })).json() as { exercicios: Array<{ seriesAlvo: number | null; series: unknown[] }> };
check("ficha voltou a 3 séries (sincronizado)", fDel.exercicios[0]?.series.length === 3 && fDel.exercicios[0]?.seriesAlvo === 3, { n: fDel.exercicios[0]?.series.length, alvo: fDel.exercicios[0]?.seriesAlvo });

// Parte B3: endpoint de ordem da sessão responde e sincroniza (com 1 exercício é no-op, valida o contrato).
const ord = await app.inject({ method: "PATCH", url: `/api/v1/sessoes/${sid}/ordem`, headers: { cookie }, payload: { ordem: [reid] } });
check("reordenar sessão => 200", ord.statusCode === 200, ord.statusCode);
const ordBody = ord.json() as { exercicios: Array<{ rotinaExercicioId: string | null }> };
check("sessão volta com o exercício", ordBody.exercicios[0]?.rotinaExercicioId === reid, ordBody.exercicios[0]?.rotinaExercicioId);
const ordRuim = await app.inject({ method: "PATCH", url: `/api/v1/sessoes/__inexistente__/ordem`, headers: { cookie }, payload: { ordem: [reid] } });
check("reordenar sessão inexistente => 404", ordRuim.statusCode === 404, ordRuim.statusCode);

const re = await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: `outro_${t}`, rotinaId: rid } });
const reJson = re.json() as { id: string; exercicios: Array<{ series: Array<{ peso: number | null }> }> };
check("retomar => mesma sessão", reJson.id === sid, reJson.id);
check("peso persistido", reJson.exercicios[0]?.series[0]?.peso === 50);

const conc = await app.inject({ method: "POST", url: `/api/v1/sessoes/${sid}/concluir`, headers: { cookie } });
check("concluir => 200", conc.statusCode === 200, conc.statusCode);
const resumo = conc.json() as { duracaoSeg: number; seriesConcluidas: number; volumeKg: number };
check("resumo traz 2 séries concluídas + volume 995 (50×10 + 55×9)", resumo.seriesConcluidas === 2 && resumo.volumeKg === 995, resumo);

const hist = await app.inject({ method: "GET", url: `/api/v1/exercicios/${exId}/historico`, headers: { cookie } });
const histJson = hist.json() as Array<{ pesos: number[] }>;
check("histórico traz a sessão", histJson.some((h) => h.pesos.includes(50)));

const sid2 = `smk_ses2_${t}`;
const ini2 = await app.inject({ method: "POST", url: "/api/v1/sessoes", headers: { cookie }, payload: { id: sid2, rotinaId: rid } });
const sess2 = ini2.json() as { exercicios: Array<{ ultimaVez: number[]; series: Array<{ peso: number | null }> }> };
check("nova sessão tem 'última vez' com 50", sess2.exercicios[0]?.ultimaVez.includes(50) === true);
check("Parte A: nova sessão pré-preenche a carga (peso=50)", sess2.exercicios[0]?.series[0]?.peso === 50, sess2.exercicios[0]?.series[0]?.peso);

const lista = await app.inject({ method: "GET", url: "/api/v1/sessoes", headers: { cookie } });
check("listar concluídas => 200 com 1+", lista.statusCode === 200 && (lista.json() as unknown[]).length >= 1);

// Histórico: registrar treino passado, conferir detalhe por snapshot, remover.
const hid = `smk_hist_${t}`;
const dataPassada = "2026-01-15T12:00:00.000Z";
const cri = await app.inject({ method: "POST", url: "/api/v1/sessoes/historico", headers: { cookie }, payload: { id: hid, rotinaId: rid, data: dataPassada } });
check("criar treino no histórico => 201", cri.statusCode === 201, cri.statusCode);
const det = await app.inject({ method: "GET", url: `/api/v1/sessoes/${hid}`, headers: { cookie } });
const detJson = det.json() as { status: string; iniciadaEm: string; exercicios: Array<{ exercicio: { nome: string }; series: Array<{ concluida: boolean }> }> };
check("detalhe traz status concluida + data passada", detJson.status === "concluida" && detJson.iniciadaEm === dataPassada, detJson.iniciadaEm);
check("detalhe (snapshot) traz o exercício e séries", (detJson.exercicios[0]?.series.length ?? 0) === 3 && detJson.exercicios[0]?.series[0]?.concluida === true);
const naLista = (await app.inject({ method: "GET", url: "/api/v1/sessoes", headers: { cookie } })).json() as Array<{ id: string }>;
check("treino histórico aparece na lista", naLista.some((s) => s.id === hid));
const rem = await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${hid}/historico`, headers: { cookie } });
check("remover do histórico => 204", rem.statusCode === 204, rem.statusCode);
const semHist = (await app.inject({ method: "GET", url: "/api/v1/sessoes", headers: { cookie } })).json() as Array<{ id: string }>;
check("treino sumiu da lista após remover", !semHist.some((s) => s.id === hid));

await app.inject({ method: "DELETE", url: `/api/v1/sessoes/${sid2}`, headers: { cookie } });
await pool!.query("DELETE FROM sessoes WHERE id IN ($1,$2)", [sid, sid2]);
await pool!.query("DELETE FROM rotinas WHERE id = $1", [rid]);

console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close();
await pool!.end();
process.exit(falhas === 0 ? 0 : 1);
