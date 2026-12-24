import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarComCache, type Guardador } from "./cache-api.ts";

function memoria(): Guardador & { dados: Map<string, Response> } {
  const dados = new Map<string, Response>();
  return {
    dados,
    guardar: async (u, r) => { dados.set(u, r); },
    ler: async (u) => dados.get(u)?.clone(),
  };
}
const semRede = async (): Promise<Response> => { throw new TypeError("Failed to fetch"); };

test("com rede, devolve a resposta e guarda uma cópia", async () => {
  const g = memoria();
  const r = await buscarComCache("/x", async () => new Response("novo"), g);
  assert.equal(await r.text(), "novo");
  assert.equal(await g.dados.get("/x")!.text(), "novo");
});

test("sem rede, devolve a última resposta", async () => {
  const g = memoria();
  await g.guardar("/x", new Response("antigo"));
  assert.equal(await (await buscarComCache("/x", semRede, g)).text(), "antigo");
});

test("sem rede e sem cópia, o erro de rede sobe", async () => {
  await assert.rejects(buscarComCache("/x", semRede, memoria()), TypeError);
});

test("erro do servidor não é guardado nem trocado pela cópia", async () => {
  const g = memoria();
  await g.guardar("/x", new Response("antigo"));
  const r = await buscarComCache("/x", async () => new Response("nao", { status: 401 }), g);
  assert.equal(r.status, 401);
  assert.equal(await g.dados.get("/x")!.clone().text(), "antigo");
});

test("falha ao guardar não derruba a resposta", async () => {
  const g: Guardador = { guardar: async () => { throw new Error("quota"); }, ler: async () => undefined };
  assert.equal(await (await buscarComCache("/x", async () => new Response("ok"), g)).text(), "ok");
});
