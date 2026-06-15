import type { FastifyInstance } from "fastify";
import * as restDb from "../db/rest.js";

export async function descansoRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/rest/schedule", async (req, reply) => {
    const b = req.body as { id?: string; atrasoSeg?: number; titulo?: string; corpo?: string };
    if (!b?.id || typeof b.atrasoSeg !== "number" || b.atrasoSeg <= 0) {
      return reply.code(400).send({ error: "id e atrasoSeg (>0) são obrigatórios" });
    }
    await restDb.agendar(req.usuario!.id, b.id, Math.min(3600, Math.floor(b.atrasoSeg)), b.titulo ?? "Descanso", b.corpo ?? "Hora da próxima série");
    return reply.code(201).send({ ok: true });
  });

  app.delete("/api/v1/rest/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    await restDb.cancelar(req.usuario!.id, id);
    return reply.code(204).send();
  });
}
