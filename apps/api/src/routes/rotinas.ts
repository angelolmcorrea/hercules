import type { FastifyInstance } from "fastify";
import type { RotinaExercicioInput, RotinaInput } from "@hercules/shared";
import * as rotinasDb from "../db/rotinas.js";

export async function rotinasRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/rotinas", async () => rotinasDb.listar());

  app.get("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await rotinasDb.buscarComExercicios(id);
    if (!r) return reply.code(404).send({ error: "rotina não encontrada" });
    return r;
  });

  app.post("/api/v1/rotinas", async (req, reply) => {
    const body = req.body as Partial<RotinaInput>;
    if (!body?.id || !body.nome?.trim()) return reply.code(400).send({ error: "id e nome são obrigatórios" });
    const r = await rotinasDb.criar({ id: body.id, nome: body.nome.trim(), posicao: body.posicao, diaSemana: body.diaSemana });
    return reply.code(201).send(r);
  });

  app.patch("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { nome?: string; posicao?: number; diaSemana?: string | null };
    if (body.nome !== undefined && !body.nome.trim()) return reply.code(400).send({ error: "nome não pode ser vazio" });
    const r = await rotinasDb.atualizar(id, { nome: body.nome?.trim(), posicao: body.posicao, diaSemana: body.diaSemana });
    if (!r) return reply.code(404).send({ error: "rotina não encontrada" });
    return r;
  });

  app.delete("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await rotinasDb.softDelete(id))) return reply.code(404).send({ error: "rotina não encontrada" });
    return reply.code(204).send();
  });

  app.post("/api/v1/rotinas/:id/exercicios", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<RotinaExercicioInput>;
    if (!body?.id || !body.exercicioId) return reply.code(400).send({ error: "id e exercicioId são obrigatórios" });
    try {
      await rotinasDb.adicionarExercicio(id, body as RotinaExercicioInput);
      return reply.code(201).send({ ok: true });
    } catch (err) {
      if ((err as { code?: string }).code === "23503") return reply.code(400).send({ error: "rotina ou exercício inexistente" });
      throw err;
    }
  });

  app.patch("/api/v1/rotina-exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { posicao?: number; seriesAlvo?: number | null; repsAlvo?: string | null; descansoSeg?: number | null; pesoAlvo?: number | null };
    const ok = await rotinasDb.atualizarExercicio(id, body);
    if (!ok) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });

  app.delete("/api/v1/rotina-exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await rotinasDb.removerExercicio(id))) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });
}
