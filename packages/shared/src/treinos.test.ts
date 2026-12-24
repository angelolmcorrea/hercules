import { test } from "node:test";
import assert from "node:assert/strict";
import { proximoNomeTreino } from "./treinos.ts";

test("primeiro treino é o 01", () => assert.equal(proximoNomeTreino([]), "Treino 01"));
test("segue o maior número, mesmo com buraco", () => assert.equal(proximoNomeTreino(["Treino 01", "Treino 04"]), "Treino 05"));
test("ignora os prontos e os renomeados", () => assert.equal(proximoNomeTreino(["Treino 2 dias", "Treino 4 dias", "Férias"]), "Treino 01"));
test("passa de 99", () => assert.equal(proximoNomeTreino(["Treino 99"]), "Treino 100"));
