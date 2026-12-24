import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import { PRODUTO_PLAY } from "@hercules/shared";
import { ehAndroid } from "../../lib/plataforma.ts";
import { lerCompras, lerOfertas, type CompraNoAparelho, type Oferta } from "./ofertas.ts";

export interface Loja {
  ofertas(comTeste: boolean): Promise<Oferta[]>;
  comprar(o: Oferta, playContaId: string, tokenAtual: string | null): Promise<string>;
  compras(): Promise<CompraNoAparelho[]>;
  gerenciar(): Promise<void>;
}

let pronta: Promise<void> | null = null;
// Quem confirma a compra ao Google é o servidor, depois de gravar.
function preparar(): Promise<void> {
  pronta ??= NativePurchases.configure({ autoFinishTransactions: false }).catch((e: unknown) => { pronta = null; throw e; });
  return pronta;
}

const play: Loja = {
  async ofertas(comTeste) {
    await preparar();
    const { products } = await NativePurchases.getProducts({ productIdentifiers: [PRODUTO_PLAY], productType: PURCHASE_TYPE.SUBS });
    return lerOfertas(products, comTeste);
  },
  async comprar(o, playContaId, tokenAtual) {
    await preparar();
    const t = await NativePurchases.purchaseProduct({
      productIdentifier: PRODUTO_PLAY, planIdentifier: o.plano, offerToken: o.tokenOferta, productType: PURCHASE_TYPE.SUBS,
      appAccountToken: playContaId, autoAcknowledgePurchases: false,
      ...(tokenAtual ? { oldPurchaseToken: tokenAtual, oldProductIdentifier: PRODUTO_PLAY, replacementMode: "WITH_TIME_PRORATION" as const } : {}),
    });
    if (!t.purchaseToken) throw new Error("compra sem token");
    return t.purchaseToken;
  },
  async compras() {
    await preparar();
    return lerCompras((await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.SUBS })).purchases);
  },
  gerenciar: () => NativePurchases.manageSubscriptions(),
};

// Só para o emulador, que não tem o produto na Play. O build de release recusa esta variável.
const SIMULADA = import.meta.env?.VITE_LOJA_SIMULADA === "1";
export async function abrirLoja(): Promise<Loja | null> {
  if (!ehAndroid()) return null;
  if (SIMULADA) return (await import("./loja-simulada.ts")).lojaSimulada;
  return play;
}
