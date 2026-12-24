import type { Loja } from "./loja.ts";
import type { CompraNoAparelho } from "./ofertas.ts";

// Loja falsa do emulador. O servidor local só aceita estes tokens com scripts/servidor-simulado.ts.
const CHAVE = "hercules.loja-simulada";
const ler = (): CompraNoAparelho[] => JSON.parse(localStorage.getItem(CHAVE) ?? "[]") as CompraNoAparelho[];
export const lojaSimulada: Loja = {
  ofertas: async (comTeste) => [
    { plano: "mensal", preco: "R$ 9,90", tokenOferta: "m", diasGratis: comTeste ? 7 : 0 },
    { plano: "anual", preco: "R$ 99,00", tokenOferta: "a", diasGratis: comTeste ? 7 : 0 },
  ],
  comprar: async (o, contaId, tokenAtual) => {
    const token = `sim|${o.plano}|${contaId}|${Date.now()}|${tokenAtual?.split("|")[3] ?? ""}`;
    localStorage.setItem(CHAVE, JSON.stringify([{ token, contaId, confirmada: true }]));
    return token;
  },
  compras: async () => ler(),
  gerenciar: async () => {},
};
