import { test } from "node:test";
import assert from "node:assert/strict";
import type { Product, Transaction } from "@capgo/native-purchases";
import { comprasParaReenviar, lerCompras, lerFalha, lerOfertas, primeiraCobranca } from "./ofertas.ts";

const p = (identifier: string, priceString: string, offerId: string | null, gratis: number | null, extra: object = {}) => ({
  identifier, planIdentifier: "hercules_completo", priceString, offerId, offerToken: `${identifier}-${offerId ?? "base"}`,
  introductoryPrice: gratis === null ? null : { price: 0, numberOfPeriods: 1, subscriptionPeriod: { numberOfUnits: gratis, unit: 0, unitString: "day" } }, ...extra,
}) as unknown as Product;
const play = [p("anual", "R$ 99,00", null, null), p("mensal", "R$ 9,90", null, null), p("mensal", "R$ 9,90", "teste", 7), p("anual", "R$ 99,00", "teste", 7)];

test("com direito ao teste, escolhe a oferta grátis de cada plano", () => assert.deepEqual(lerOfertas(play, true).map((o) => [o.plano, o.tokenOferta, o.diasGratis]), [["mensal", "mensal-teste", 7], ["anual", "anual-teste", 7]]));
test("sem direito (a Play não manda a oferta) ou troca de plano: preço cheio", () => {
  assert.deepEqual(lerOfertas(play.slice(0, 2), true).map((o) => o.tokenOferta), ["mensal-base", "anual-base"]);
  assert.deepEqual(lerOfertas(play, false).map((o) => o.diasGratis), [0, 0]);
});
test("teste em semanas e plano desconhecido", () => {
  const semana = p("mensal", "R$ 9,90", "t", 1, { introductoryPrice: { price: 0, numberOfPeriods: 1, subscriptionPeriod: { numberOfUnits: 1, unit: 1, unitString: "week" } } });
  assert.equal(lerOfertas([semana, p("vip", "R$ 1", null, null)], true).map((o) => o.diasGratis).join(), "7");
});
test("oferta com desconto que não é teste fica de fora", () => assert.deepEqual(lerOfertas([p("mensal", "R$ 9,90", "promo", null)], true), []));
test("texto da primeira cobrança", () => {
  const hoje = new Date(2027, 0, 30, 12);
  const [m] = lerOfertas(play, true), [cheio] = lerOfertas(play, false);
  assert.match(primeiraCobranca(m!, hoje), /^7 dias grátis\. Primeira cobrança em 06\/02\/2027: R\$ 9,90\./);
  assert.equal(primeiraCobranca(cheio!, hoje), "Cobrança de R$ 9,90 hoje e todo mês, até você cancelar.");
});
test("reenvia só o que é desta conta e falta resolver", () => {
  const c = lerCompras([
    { productIdentifier: "hercules_completo", purchaseToken: "a", appAccountToken: "eu", isAcknowledged: true },
    { productIdentifier: "hercules_completo", purchaseToken: "b", appAccountToken: "outra", isAcknowledged: false },
    { productIdentifier: "outro", purchaseToken: "c", appAccountToken: "eu" },
  ] as Transaction[]);
  assert.deepEqual(comprasParaReenviar(c, "eu", false).map((x) => x.token), ["a"]);
  assert.deepEqual(comprasParaReenviar(c, "eu", true), []);
});
test("falhas da loja", () => {
  assert.deepEqual(["USER_CANCELED", "PURCHASE_PENDING", "ITEM_ALREADY_OWNED", "BILLING_UNAVAILABLE", "NETWORK_ERROR", "ERROR"].map((code) => lerFalha({ code })), ["desistiu", "pendente", "ja-tem", "sem-loja", "sem-rede", "outra"]);
  assert.equal(lerFalha(new Error("x")), "outra");
});
