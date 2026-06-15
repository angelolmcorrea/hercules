import type { FastifyInstance } from "fastify";
import type { RotinaExercicioInput, RotinaInput } from "@hercules/shared";
import * as rotinasDb from "../db/rotinas.js";

export async function rotinasRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/rotinas", async (req) => rotinasDb.listar(req.usuario!.id));

  app.get("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await rotinasDb.buscarComExercicios(req.usuario!.id, id);
    if (!r) return reply.code(404).send({ error: "rotina não encontrada" });
    return r;
  });

  app.post("/api/v1/rotinas", async (req, reply) => {
    const body = req.body as Partial<RotinaInput>;
    if (!body?.id || !body.nome?.trim()) return reply.code(400).send({ error: "id e nome são obrigatórios" });
    const r = await rotinasDb.criar(req.usuario!.id, { id: body.id, nome: body.nome.trim(), posicao: body.posicao, diaSemana: body.diaSemana });
    return reply.code(201).send(r);
  });

  app.patch("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { nome?: string; posicao?: number; diaSemana?: string | null };
    if (body.nome !== undefined && !body.nome.trim()) return reply.code(400).send({ error: "nome não pode ser vazio" });
    const r = await rotinasDb.atualizar(req.usuario!.id, id, { nome: body.nome?.trim(), posicao: body.posicao, diaSemana: body.diaSemana });
    if (!r) return reply.code(404).send({ error: "rotina não encontrada" });
    return r;
  });

  app.delete("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await rotinasDb.softDelete(req.usuario!.id, id))) return reply.code(404).send({ error: "rotina não encontrada" });
    return reply.code(204).send();
  });

  app.post("/api/v1/rotinas/:id/exercicios", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<RotinaExercicioInput>;
    if (!body?.id || !body.exercicioId) return reply.code(400).send({ error: "id e exercicioId são obrigatórios" });
    try {
      // rotina de outro dono (ou inexistente) => nada inserido => 404.
      const ok = await rotinasDb.adicionarExercicio(req.usuario!.id, id, body as RotinaExercicioInput);
      if (!ok) return reply.code(404).send({ error: "rotina não encontrada" });
      return reply.code(201).send({ ok: true });
    } catch (err) {
      if ((err as { code?: string }).code === "23503") return reply.code(400).send({ error: "rotina ou exercício inexistente" });
      throw err;
    }
  });

  app.patch("/api/v1/rotina-exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { posicao?: number; seriesAlvo?: number | null; repsAlvo?: string | null; descansoSeg?: number | null; pesoAlvo?: number | null };
    const ok = await rotinasDb.atualizarExercicio(req.usuario!.id, id, body);
    if (!ok) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });

  app.delete("/api/v1/rotina-exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await rotinasDb.removerExercicio(req.usuario!.id, id))) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });
}
