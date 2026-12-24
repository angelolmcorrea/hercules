import type { FastifyInstance } from "fastify";
import type { AssinaturaInput, FichaLivreInput } from "@hercules/shared";
import { registrarCompra } from "../db/assinaturas.js";
import { escolherFichaLivre, obterPlano } from "../db/plano.js";
import { checarLimite, registrarFalha } from "../lib/rate-limit.js";

export const motivoDaFalha = (e: unknown): { motivo: string } => ({ motivo: e instanceof Error ? e.message : "desconhecido" });

export async function assinaturaRoutes(app: FastifyInstance): Promise<void> {
  // Compra nova, reenvio na abertura do app e "Restaurar compra".
  app.post("/api/v1/assinatura", async (req, reply) => {
    const { token } = (req.body ?? {}) as Partial<AssinaturaInput>;
    if (typeof token !== "string" || !token || token.length > 2000) return reply.code(400).send({ error: "token é obrigatório" });
    const id = req.usuario!.id, chave = `assinatura:${id}`;
    if (!checarLimite(chave, Date.now()).permitido) return reply.code(429).send({ error: "muitas tentativas; aguarde alguns minutos" });
    let r;
    try {
      r = await registrarCompra(id, token, (e) => req.log.warn(motivoDaFalha(e), "compra gravada, confirmação pendente"));
    } catch (e) {
      req.log.error(motivoDaFalha(e), "falha ao consultar a Play");
      return reply.code(503).send({ error: "não conseguimos falar com o Google agora; sua compra está guardada e tentaremos de novo", motivo: "google-fora" });
    }
    if (r === "ok") return obterPlano(id);
    registrarFalha(chave, Date.now(), 10);
    if (r === "outra-conta") return reply.code(409).send({ error: "essa assinatura já está em outra conta do Hércules; entre com ela para usar", motivo: "outra-conta" });
    return reply.code(422).send({ error: "o Google não reconheceu essa compra", motivo: "invalida" });
  });

  app.post("/api/v1/assinatura/ficha-livre", async (req, reply) => {
    const { rotinaId } = (req.body ?? {}) as Partial<FichaLivreInput>;
    if (typeof rotinaId !== "string" || !rotinaId) return reply.code(400).send({ error: "rotinaId é obrigatório" });
    const r = await escolherFichaLivre(req.usuario!.id, rotinaId);
    if (r === "inexistente") return reply.code(404).send({ error: "ficha não encontrada" });
    if (r === "nao-precisa") return reply.code(409).send({ error: "não há ficha para escolher agora" });
    return obterPlano(req.usuario!.id);
  });
}
