import type { Product, Transaction } from "@capgo/native-purchases";
import { PRODUTO_PLAY, type PlanoPlay } from "@hercules/shared";

// Preço e teste vêm sempre da Play; nada fixo no código.
export interface Oferta {
  plano: PlanoPlay;
  preco: string; // já formatado pela Play, com a moeda da pessoa
  tokenOferta: string;
  diasGratis: number;
}
export interface CompraNoAparelho { token: string; contaId: string | null; confirmada: boolean }

const DIAS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };

// Cada plano vem uma vez no preço cheio e, para quem tem direito, outra vez com o teste.
export function lerOfertas(produtos: Product[], comTeste: boolean): Oferta[] {
  const ofertas = produtos.flatMap((p): Oferta[] => {
    if ((p.identifier !== "mensal" && p.identifier !== "anual") || !p.offerToken || !p.priceString) return [];
    const intro = p.introductoryPrice;
    const periodo = intro && intro.price === 0 ? intro.subscriptionPeriod : null;
    const diasGratis = periodo ? periodo.numberOfUnits * (DIAS[periodo.unitString ?? ""] ?? 0) * Math.max(1, intro!.numberOfPeriods) : 0;
    // Oferta que não é teste grátis: não sabemos explicar o preço, então não vendemos por ela.
    if (p.offerId && diasGratis === 0) return [];
    return [{ plano: p.identifier, preco: p.priceString, tokenOferta: p.offerToken, diasGratis }];
  });
  return (["mensal", "anual"] as const).flatMap((plano) => {
    const doPlano = ofertas.filter((o) => o.plano === plano && (comTeste || o.diasGratis === 0));
    const melhor = doPlano.sort((a, b) => b.diasGratis - a.diasGratis)[0];
    return melhor ? [melhor] : [];
  });
}

export function lerCompras(compras: Transaction[]): CompraNoAparelho[] {
  return compras.flatMap((c) => c.productIdentifier === PRODUTO_PLAY && c.purchaseToken
    ? [{ token: c.purchaseToken, contaId: c.appAccountToken ?? null, confirmada: c.isAcknowledged === true }] : []);
}
// Na abertura do app: só o que é desta conta e o servidor ainda não resolveu.
export function comprasParaReenviar(compras: CompraNoAparelho[], playContaId: string, temAssinatura: boolean): CompraNoAparelho[] {
  return compras.filter((c) => c.contaId === playContaId && (!c.confirmada || !temAssinatura));
}

export function primeiraCobranca(o: Oferta, hoje: Date): string {
  const quando = new Date(hoje.getTime() + o.diasGratis * 24 * 60 * 60 * 1000).toLocaleDateString("pt-BR");
  const ciclo = o.plano === "mensal" ? "todo mês" : "todo ano";
  return o.diasGratis > 0
    ? `${o.diasGratis} dias grátis. Primeira cobrança em ${quando}: ${o.preco}. Depois, ${o.preco} ${ciclo}, até você cancelar. Cancelando antes de ${quando}, não paga nada.`
    : `Cobrança de ${o.preco} hoje e ${ciclo}, até você cancelar.`;
}

export type FalhaLoja = "desistiu" | "pendente" | "ja-tem" | "sem-loja" | "sem-rede" | "outra";
export function lerFalha(e: unknown): FalhaLoja {
  const codigo = (e as { code?: string } | null)?.code ?? "";
  if (codigo === "USER_CANCELED") return "desistiu";
  if (codigo === "PURCHASE_PENDING") return "pendente";
  if (codigo === "ITEM_ALREADY_OWNED") return "ja-tem";
  if (["BILLING_UNAVAILABLE", "FEATURE_NOT_SUPPORTED", "PRODUCT_NOT_FOUND", "ITEM_UNAVAILABLE"].includes(codigo)) return "sem-loja";
  if (["NETWORK_ERROR", "SERVICE_UNAVAILABLE", "SERVICE_TIMEOUT", "SERVICE_DISCONNECTED", "BILLING_SETUP_TIMEOUT", "BILLING_SETUP_FAILED"].includes(codigo)) return "sem-rede";
  return "outra";
}
export const TEXTO_FALHA: Record<Exclude<FalhaLoja, "desistiu">, string> = {
  "pendente": "Pagamento em análise. Assim que o Google confirmar, sua assinatura libera sozinha.",
  "ja-tem": "Esta conta Google já tem a assinatura. Toque em Restaurar compra.",
  "sem-loja": "A assinatura não está disponível neste aparelho. Confira se a Play Store está atualizada e com uma conta Google.",
  "sem-rede": "Não conseguimos falar com a Play Store. Confira a internet e tente de novo.",
  "outra": "A compra não foi concluída. Tente de novo.",
};
