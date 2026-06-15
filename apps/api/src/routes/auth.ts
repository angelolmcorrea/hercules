import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { autenticado, cookieAuth } from "../lib/auth.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as { senha?: string };
    if (!config.appSenha) return reply.code(204).send(); // sem senha => login desnecessário
    if (!body.senha || body.senha !== config.appSenha) {
      return reply.code(401).send({ error: "senha incorreta" });
    }
    reply.header("set-cookie", cookieAuth());
    return reply.code(204).send();
  });

  app.get("/api/v1/auth/check", async (req, reply) => {
    return reply.code(autenticado(req) ? 204 : 401).send();
  });
}
