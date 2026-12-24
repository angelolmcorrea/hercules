import { test } from "node:test";
import assert from "node:assert/strict";
import { deveCancelarAviso, montarNotificacao } from "./regras-aviso.ts";

const quando = new Date("2026-12-24T12:00:00Z");

test("pular sempre cancela o aviso", () => {
  assert.equal(deveCancelarAviso({ pulou: true, android: true, oculto: true }), true);
});

test("Android com a tela apagada: o fim natural não cancela o aviso que está para tocar", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: true, oculto: true }), false);
});

test("Android com o app na frente: o bipe já avisou, cancela", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: true, oculto: false }), true);
});

test("site e iOS seguem cancelando no fim natural", () => {
  assert.equal(deveCancelarAviso({ pulou: false, android: false, oculto: true }), true);
});

test("Android: canal próprio, fura o Doze e não manda sound", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: true, exato: true });
  assert.equal(n.channelId, "descanso");
  assert.equal(n.isExactNotification, true);
  assert.deepEqual(n.schedule, { at: quando, allowWhileIdle: true });
  assert.equal("sound" in n, false);
});

test("Android sem permissão: pede alarme aproximado, para não abrir a configuração no meio do treino", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: true, exato: false });
  assert.equal(n.isExactNotification, false);
});

test("iOS continua com o som padrão e sem campos do Android", () => {
  const n = montarNotificacao({ id: 7, titulo: "T", corpo: "C", quando, android: false, exato: false });
  assert.deepEqual(n, { id: 7, title: "T", body: "C", schedule: { at: quando }, sound: "default" });
});
