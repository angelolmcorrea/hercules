import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { autenticado, clientIp, cookieAuth } from "../lib/auth.js";
import { checarLimite, registrarFalha, registrarSucesso } from "../lib/rate-limit.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as { senha?: string };
    if (!config.appSenha) return reply.code(204).send(); // sem senha => login desnecessário
    const ip = clientIp(req);
    const agora = Date.now();
    const lim = checarLimite(ip, agora);
    if (!lim.permitido) {
      reply.header("retry-after", String(lim.esperaSeg ?? 60));
      return reply.code(429).send({ error: "muitas tentativas; tente novamente em alguns minutos" });
    }
    if (!body.senha || body.senha !== config.appSenha) {
      registrarFalha(ip, agora);
      return reply.code(401).send({ error: "senha incorreta" });
    }
    registrarSucesso(ip);
    reply.header("set-cookie", cookieAuth());
    return reply.code(204).send();
  });

  app.get("/api/v1/auth/check", async (req, reply) => {
    return reply.code(autenticado(req) ? 204 : 401).send();
  });
}
