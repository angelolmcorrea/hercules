import { test } from "node:test";
import assert from "node:assert/strict";
import { prefixarMidia, urlMidia } from "./api.ts";

test("prefixarMidia: path relativo ganha o prefixo da base (caso app nativo)", () => {
  assert.equal(
    prefixarMidia("https://api.hercules.app", "/exercicios-media/3_4_Sit-Up/0.jpg"),
    "https://api.hercules.app/exercicios-media/3_4_Sit-Up/0.jpg",
  );
});

test("prefixarMidia: base vazia deixa o path relativo inalterado (caso web/PWA)", () => {
  assert.equal(prefixarMidia("", "/exercicios-media/3_4_Sit-Up/0.jpg"), "/exercicios-media/3_4_Sit-Up/0.jpg");
});

test("prefixarMidia: URL já absoluta passa direto, mesmo com base não-vazia (sem prefixo duplicado)", () => {
  assert.equal(prefixarMidia("https://api.hercules.app", "https://cdn.exemplo.com/foto.jpg"), "https://cdn.exemplo.com/foto.jpg");
});

test("prefixarMidia: URL http (não só https) também é tratada como absoluta", () => {
  assert.equal(prefixarMidia("https://api.hercules.app", "http://cdn.exemplo.com/foto.jpg"), "http://cdn.exemplo.com/foto.jpg");
});

// urlMidia é o wrapper usado pelo app: delega pra prefixarMidia com a BASE do
// módulo. Fora do Vite (aqui, via tsx --test) import.meta.env é undefined e
// BASE resolve pra "" — o mesmo valor que ela tem em produção no PWA, então
// isso cobre o caso web de ponta a ponta (com a BASE real do módulo, não uma
// injetada no teste).
test("urlMidia: com BASE vazia (ambiente de teste / PWA), path relativo passa igual", () => {
  assert.equal(urlMidia("/exercicios-media/3_4_Sit-Up/0.jpg"), "/exercicios-media/3_4_Sit-Up/0.jpg");
});
