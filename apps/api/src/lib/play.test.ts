import { test } from "node:test";
import assert from "node:assert/strict";
import { criarClientePlay, lerCompra } from "./play.js";

const corpo = (extra: object = {}, item: object = {}) => ({
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
  acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
  externalAccountIdentifiers: { obfuscatedExternalAccountId: "conta-1" },
  lineItems: [{ productId: "hercules_completo", expiryTime: "2027-02-01T00:00:00Z", autoRenewingPlan: { autoRenewEnabled: true }, offerDetails: { basePlanId: "mensal" }, ...item }],
  ...extra,
});
const cliente = (status: number, body: unknown = {}, visto: string[] = []) => criarClientePlay({
  pacote: "com.x", acesso: async () => "acesso",
  buscar: (async (u: string, o: RequestInit) => { visto.push(`${o.method} ${u}`); return new Response(JSON.stringify(body), { status }); }) as typeof fetch,
});

test("lê compra ativa", () => assert.deepEqual(lerCompra(corpo()), {
  estado: "ativa", plano: "mensal", validade: new Date("2027-02-01T00:00:00Z"), renova: true, confirmada: false, contaId: "conta-1", tokenAnterior: null,
}));
test("traduz cada estado", () => {
  const e = (s: string) => lerCompra(corpo({ subscriptionState: `SUBSCRIPTION_STATE_${s}` }))?.estado;
  assert.deepEqual(["CANCELED", "IN_GRACE_PERIOD", "PENDING", "ON_HOLD", "PAUSED", "EXPIRED", "PENDING_PURCHASE_CANCELED"].map(e),
    ["cancelada", "tolerancia", "pendente", "suspensa", "pausada", "encerrada", "encerrada"]);
  assert.equal(e("NOVO_ESTADO"), undefined);
});
test("cancelada não renova", () => assert.equal(lerCompra(corpo({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }))?.renova, false));
test("recusa outro produto, outro plano e corpo vazio", () => {
  assert.equal(lerCompra(corpo({}, { productId: "outro" })), null);
  assert.equal(lerCompra(corpo({}, { offerDetails: { basePlanId: "semanal" } })), null);
  assert.equal(lerCompra({}), null);
});
test("compra pendente vem sem validade", () => assert.equal(lerCompra(corpo({ subscriptionState: "SUBSCRIPTION_STATE_PENDING" }, { expiryTime: undefined }))?.validade, null));
test("respostas do Google", async () => {
  assert.equal((await cliente(200, corpo()).consultar("t")).tipo, "ok");
  assert.equal((await cliente(404).consultar("t")).tipo, "invalida");
  assert.equal((await cliente(410).consultar("t")).tipo, "expirada");
  for (const s of [401, 403, 429, 500]) await assert.rejects(cliente(s).consultar("t"), new RegExp(String(s)));
});
test("erro de rede não carrega o token", async () => {
  const c = criarClientePlay({ pacote: "com.x", acesso: async () => "a", buscar: (async (u: string) => { throw new Error(u); }) as typeof fetch });
  await assert.rejects(c.consultar("segredo-da-compra"), (e: Error) => !e.message.includes("segredo-da-compra"));
});
test("endereços da consulta e da confirmação", async () => {
  const v: string[] = [], c = cliente(200, corpo(), v);
  await c.consultar("a/b"); await c.confirmar("a/b");
  assert.deepEqual(v.map((x) => x.split("/applications/")[1]), ["com.x/purchases/subscriptionsv2/tokens/a%2Fb", "com.x/purchases/subscriptions/hercules_completo/tokens/a%2Fb:acknowledge"]);
  assert.ok(v[1]!.startsWith("POST"));
});
