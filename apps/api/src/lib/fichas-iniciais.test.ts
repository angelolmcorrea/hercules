import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FICHAS_INICIAIS, prescricao } from "./fichas-iniciais.js";

const catalogo = new Set((JSON.parse(readFileSync(new URL("../../seeds/exercicios.seed.json", import.meta.url), "utf8").replace(/^\uFEFF/, "")) as { id: string }[]).map((e) => e.id));

test("todo exercício das fichas existe no catálogo e não repete na mesma ficha", () => {
  for (const fichas of Object.values(FICHAS_INICIAIS)) for (const f of fichas) {
    assert.equal(new Set(f.exercicios).size, f.exercicios.length, f.nome);
    for (const id of f.exercicios) assert.ok(catalogo.has(id), id);
  }
});

test("a quantidade de dias marcados é a escolhida, sem dia repetido", () => {
  for (const [dias, fichas] of Object.entries(FICHAS_INICIAIS)) {
    const marcados = fichas.flatMap((f) => f.dias);
    assert.equal(marcados.length, Number(dias));
    assert.equal(new Set(marcados).size, Number(dias));
  }
});

test("panturrilha e abdômen: 15 repetições e 60 s; o resto, 12 e 90 s", () => {
  assert.deepEqual(prescricao("crunches"), { reps: "15", descansoSeg: 60 });
  assert.deepEqual(prescricao("machine-leg-press"), { reps: "12", descansoSeg: 90 });
});
