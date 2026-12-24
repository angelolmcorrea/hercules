import type { Plano } from "@hercules/shared";

export const GERENCIAR_PLAY = "https://play.google.com/store/account/subscriptions?sku=hercules_completo&package=com.correainfo.hercules";
const dia = (iso: string): string => new Date(iso).toLocaleDateString("pt-BR");

export function resumoDoPlano(p: Plano): string {
  if (p.origem === "cortesia" || p.origem === "cobranca-desligada") return "Seu acesso é completo, sem cobrança.";
  if (p.origem === "assinatura") {
    const nome = p.periodo === "anual" ? "Plano anual" : "Plano mensal";
    if (p.estado === "tolerancia") return `${nome}. O último pagamento falhou: confira a forma de pagamento na Play Store para não perder o acesso.`;
    if (!p.validade) return `${nome}.`;
    return p.renova ? `${nome}. Renova em ${dia(p.validade)}.` : `${nome}, cancelado. Vale até ${dia(p.validade)}.`;
  }
  if (p.estado === "pendente") return "Plano grátis. Há um pagamento em análise no Google.";
  if (p.estado === "suspensa") return "Plano grátis. Sua assinatura está suspensa por falta de pagamento: acerte na Play Store para voltar.";
  if (p.estado === "pausada") return "Plano grátis. Sua assinatura está pausada na Play Store.";
  if (p.estado === "encerrada") return "Plano grátis. Sua assinatura terminou.";
  return "Plano grátis.";
}
