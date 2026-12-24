import { test } from "node:test";
import assert from "node:assert/strict";
import { midiasDoSeed, faltando } from "./embarcar-midia.ts";

const seed = [
  { demoVideoUrl: "/exercicios-media/kit/a.mp4", thumbUrl: "/exercicios-media/kit/a_thumb.webp", demoImagens: [] },
  { demoVideoUrl: "/exercicios-media/kit/a.mp4", thumbUrl: null, demoImagens: ["/exercicios-media/b/0.jpg"] },
];

test("junta vídeo, miniatura e imagens, sem repetir", () => {
  assert.deepEqual(midiasDoSeed(seed), [
    "/exercicios-media/b/0.jpg", "/exercicios-media/kit/a.mp4", "/exercicios-media/kit/a_thumb.webp",
  ]);
});

test("aponta o que não existe na pasta", () => {
  assert.deepEqual(faltando(["/exercicios-media/a", "/exercicios-media/b"], (c) => c.endsWith("a")), ["/exercicios-media/b"]);
});

test("recusa caminho que sai da pasta de mídia", () => {
  assert.throws(() => midiasDoSeed([{ demoVideoUrl: "/exercicios-media/../x.mp4" }]), /fora da pasta/);
});
