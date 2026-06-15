import type { FastifyInstance } from "fastify";
import type { ConcluirCorridaInput, IniciarCorridaInput } from "@hercules/shared";
import * as corridasDb from "../db/corridas.js";

export async function corridasRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/corridas", async (req, reply) => {
    const body = req.body as Partial<IniciarCorridaInput>;
    if (!body?.id) return reply.code(400).send({ error: "id é obrigatório" });
    const c = await corridasDb.iniciar(body.id);
    return reply.code(201).send(c);
  });

  app.get("/api/v1/corrida-ativa", async (_req, reply) => {
    const c = await corridasDb.buscarAtiva();
    if (!c) return reply.code(204).send();
    return c;
  });

  app.get("/api/v1/corridas", async () => corridasDb.listar());

  app.get("/api/v1/corridas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const c = await corridasDb.buscar(id);
    if (!c) return reply.code(404).send({ error: "corrida não encontrada" });
    return c;
  });

  app.post("/api/v1/corridas/:id/concluir", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Partial<ConcluirCorridaInput>;
    if (typeof body.duracaoSeg !== "number" || !Array.isArray(body.pontos)) {
      return reply.code(400).send({ error: "duracaoSeg e pontos são obrigatórios" });
    }
    const c = await corridasDb.concluir(id, { duracaoSeg: body.duracaoSeg, pontos: body.pontos, notas: body.notas ?? null });
    if (!c) return reply.code(404).send({ error: "corrida não encontrada ou já concluída" });
    return c;
  });

  app.delete("/api/v1/corridas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    // remove concluída (histórico) ou descarta a em andamento
    const ok = (await corridasDb.remover(id)) || (await corridasDb.descartar(id));
    if (!ok) return reply.code(404).send({ error: "corrida não encontrada" });
    return reply.code(204).send();
  });
}
