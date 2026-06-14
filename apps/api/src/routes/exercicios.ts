import type { FastifyInstance } from "fastify";
import * as exerciciosDb from "../db/exercicios.js";

export async function exerciciosRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/exercicios", async (req) => {
    const q = (req.query as { q?: string }).q?.trim();
    return exerciciosDb.listar(q || undefined);
  });

  app.get("/api/v1/exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ex = await exerciciosDb.buscarPorId(id);
    if (!ex) return reply.code(404).send({ error: "exercício não encontrado" });
    return ex;
  });
}
