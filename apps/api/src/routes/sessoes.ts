import type { FastifyInstance } from "fastify";
import type { IniciarSessaoInput } from "@hercules/shared";
import * as sessoesDb from "../db/sessoes.js";

export async function sessoesRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/sessoes", async (req, reply) => {
    const body = req.body as Partial<IniciarSessaoInput>;
    if (!body?.id || !body.rotinaId) return reply.code(400).send({ error: "id e rotinaId são obrigatórios" });
    const s = await sessoesDb.iniciarOuRetomar(body.id, body.rotinaId);
    if (!s) return reply.code(404).send({ error: "rotina não encontrada" });
    return reply.code(201).send(s);
  });

  app.get("/api/v1/sessao-ativa", async (_req, reply) => {
    const s = await sessoesDb.buscarAtiva();
    if (!s) return reply.code(204).send();
    return s;
  });

  app.get("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const s = await sessoesDb.buscar(id);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada" });
    return s;
  });

  app.patch("/api/v1/series/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { peso?: number | null; reps?: number | null; rpe?: number | null; aquecimento?: boolean; concluida?: boolean };
    const ok = await sessoesDb.atualizarSerie(id, body);
    if (!ok) return reply.code(404).send({ error: "série não encontrada" });
    return reply.code(204).send();
  });

  app.post("/api/v1/sessoes/:id/concluir", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await sessoesDb.concluir(id))) return reply.code(404).send({ error: "sessão não encontrada" });
    return reply.code(204).send();
  });

  app.delete("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await sessoesDb.descartar(id))) return reply.code(404).send({ error: "sessão não encontrada" });
    return reply.code(204).send();
  });

  app.get("/api/v1/exercicios/:id/historico", async (req) => {
    const { id } = req.params as { id: string };
    return sessoesDb.historicoExercicio(id);
  });

  app.get("/api/v1/sessoes", async () => sessoesDb.listarConcluidas());
}
