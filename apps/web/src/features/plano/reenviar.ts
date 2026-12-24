import { ApiError } from "../../services/api-error.ts";
import { useAuth } from "../auth/useAuth.ts";
import { abrirLoja } from "./loja.ts";
import { comprasParaReenviar } from "./ofertas.ts";
import { enviarCompra } from "./plano.api.ts";

// Compra paga cujo aviso não chegou ao servidor (app fechado ou internet caiu no meio).
export async function reenviarComprasPendentes(): Promise<void> {
  const { plano, playContaId, definirPlano } = useAuth.getState();
  if (!plano || !playContaId || plano.origem === "cortesia") return;
  const loja = await abrirLoja();
  if (!loja) return;
  for (const c of comprasParaReenviar(await loja.compras(), playContaId, plano.origem === "assinatura")) {
    try { definirPlano(await enviarCompra(c.token)); } catch (e) { if (!(e instanceof ApiError)) throw e; }
  }
}
