import { GoogleAuth } from "google-auth-library";
import { PRODUTO_PLAY, type EstadoAssinatura, type PlanoPlay } from "@hercules/shared";
import { config } from "../config.js";

export interface CompraPlay {
  estado: EstadoAssinatura;
  plano: PlanoPlay;
  validade: Date | null;
  renova: boolean;
  confirmada: boolean;
  contaId: string | null; // play_conta_id de quem comprou
  tokenAnterior: string | null; // troca entre mensal e anual, ou reassinatura
}
export type RespostaPlay = { tipo: "ok"; compra: CompraPlay } | { tipo: "invalida" } | { tipo: "expirada" };

export interface ClientePlay {
  consultar(token: string): Promise<RespostaPlay>; // lança se o Google estiver fora
  confirmar(token: string): Promise<void>;
}

const ESTADOS: Record<string, EstadoAssinatura> = {
  SUBSCRIPTION_STATE_ACTIVE: "ativa",
  SUBSCRIPTION_STATE_CANCELED: "cancelada",
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: "tolerancia",
  SUBSCRIPTION_STATE_PENDING: "pendente",
  SUBSCRIPTION_STATE_ON_HOLD: "suspensa",
  SUBSCRIPTION_STATE_PAUSED: "pausada",
  SUBSCRIPTION_STATE_EXPIRED: "encerrada",
  SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED: "encerrada",
};

interface CorpoPlay {
  subscriptionState?: string;
  acknowledgementState?: string;
  linkedPurchaseToken?: string;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId?: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean }; offerDetails?: { basePlanId?: string } }[];
}

// Null = resposta que não é do nosso produto, ou estado que não conhecemos.
export function lerCompra(c: CorpoPlay): CompraPlay | null {
  const itens = (c.lineItems ?? []).filter((i) => i.productId === PRODUTO_PLAY);
  const item = itens.sort((a, b) => (b.expiryTime ?? "").localeCompare(a.expiryTime ?? ""))[0];
  const estado = ESTADOS[c.subscriptionState ?? ""];
  const plano = item?.offerDetails?.basePlanId;
  if (!item || !estado || (plano !== "mensal" && plano !== "anual")) return null;
  const validade = item.expiryTime ? new Date(item.expiryTime) : null;
  return {
    estado, plano,
    validade: validade && !Number.isNaN(validade.getTime()) ? validade : null,
    renova: estado !== "cancelada" && item.autoRenewingPlan?.autoRenewEnabled === true,
    confirmada: c.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
    contaId: c.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    tokenAnterior: c.linkedPurchaseToken ?? null,
  };
}

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

export function criarClientePlay(o: { pacote: string; acesso: () => Promise<string>; buscar?: typeof fetch }): ClientePlay {
  const buscar = o.buscar ?? fetch;
  // O token da compra vai na URL: os erros levam só o número, para não parar no log.
  async function chamar(caminho: string, method: "GET" | "POST"): Promise<Response> {
    const cabecalho = { authorization: `Bearer ${await o.acesso()}`, "content-type": "application/json" };
    try {
      return await buscar(`${API}/${encodeURIComponent(o.pacote)}/purchases/${caminho}`, {
        method, headers: cabecalho, body: method === "POST" ? "{}" : undefined, signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new Error("Google Play: sem resposta");
    }
  }
  return {
    async consultar(token) {
      const r = await chamar(`subscriptionsv2/tokens/${encodeURIComponent(token)}`, "GET");
      if (r.status === 410) return { tipo: "expirada" };
      if (r.status === 400 || r.status === 404) return { tipo: "invalida" };
      if (!r.ok) throw new Error(`Google Play: consulta respondeu ${r.status}`);
      const compra = lerCompra((await r.json()) as CorpoPlay);
      return compra ? { tipo: "ok", compra } : { tipo: "invalida" };
    },
    async confirmar(token) {
      const r = await chamar(`subscriptions/${PRODUTO_PLAY}/tokens/${encodeURIComponent(token)}:acknowledge`, "POST");
      if (!r.ok) throw new Error(`Google Play: confirmação respondeu ${r.status}`);
    },
  };
}

let cliente: ClientePlay | null = null;
export function clientePlay(): ClientePlay | null {
  if (!cliente && config.playCredencial) {
    const auth = new GoogleAuth({ keyFile: config.playCredencial, scopes: ["https://www.googleapis.com/auth/androidpublisher"] });
    cliente = criarClientePlay({
      pacote: config.playPacote,
      acesso: async () => {
        const t = await auth.getAccessToken().catch(() => null);
        if (!t) throw new Error("Google Play: credencial recusada");
        return t;
      },
    });
  }
  return cliente;
}
export function trocarPlayNoTeste(c: ClientePlay | null): void {
  if (process.env.NODE_ENV === "production") throw new Error("só em teste");
  cliente = c;
}
