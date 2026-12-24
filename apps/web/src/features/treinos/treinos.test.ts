import { test } from "node:test";
import assert from "node:assert/strict";
import type { Rotina, TreinoComFichas } from "@hercules/shared";
import { ativoPrimeiro, contarFichas, diasDoTreino, proximaPosicao, treinoAtivo } from "./treinos.ts";
import { comInternet } from "./treinos.api.ts";
import { ApiError } from "../../services/api-error.ts";
import { proximasFichas } from "../../lib/proxima-ficha.ts";

const f = (id: string, posicao: number, diasSemana: number[]): Rotina => ({ id, treinoId: "t", nome: id, posicao, diasSemana, criadoEm: "", atualizadoEm: "" });
const t = (id: string, ativo: boolean, fichas: Rotina[] = []): TreinoComFichas => ({ id, nome: id, posicao: 0, ativo, criadoEm: "", atualizadoEm: "", fichas });

test("acha o ativo; sem ativo ou sem dados, nada", () => {
  assert.equal(treinoAtivo([t("a", false), t("b", true)])?.id, "b");
  assert.equal(treinoAtivo([t("a", false)]), undefined);
  assert.equal(treinoAtivo(undefined), undefined);
});
test("ativo vem primeiro e o resto mantém a ordem", () => assert.deepEqual(ativoPrimeiro([t("a", false), t("b", false), t("c", true)]).map((x) => x.id), ["c", "a", "b"]));
test("posição nova não colide depois de apagar uma ficha", () => { assert.equal(proximaPosicao([]), 0); assert.equal(proximaPosicao([f("a", 0, []), f("c", 2, [])]), 3); });
test("dias do treino sem repetir", () => assert.deepEqual(diasDoTreino([f("a", 0, [1, 4]), f("b", 1, [1])]), [1, 4]));
test("quantidade de fichas", () => assert.deepEqual([0, 1, 3].map(contarFichas), ["Nenhuma ficha", "1 ficha", "3 fichas"]));
test("ficha de hoje em treino inativo não aparece nas próximas", () => {
  const treinos = [t("a", true, [f("a1", 0, [2])]), t("b", false, [f("b1", 0, [1])])];
  assert.deepEqual(proximasFichas(treinoAtivo(treinos)!.fichas, [], 1).map((x) => x.id), ["a1"]);
});
test("rede caída vira aviso em português; erro do servidor passa como veio", async () => {
  await assert.rejects(comInternet(() => Promise.reject(new TypeError("Failed to fetch"))), /Sem internet/);
  await assert.rejects(comInternet(() => Promise.reject(new ApiError(409, "ative outro treino"))), /ative outro treino/);
});
