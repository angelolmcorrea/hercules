import type { FastifyInstance } from "fastify";
import type { RotinaExercicioInput, RotinaInput } from "@hercules/shared";
import * as rotinasDb from "../db/rotinas.js";

// Valida/normaliza dias da semana: array de inteiros 0–6, sem repetição.
function diasValidos(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v)];
  if (out.some((d) => !Number.isInteger(d) || (d as number) < 0 || (d as number) > 6)) return null;
  return out as number[];
}

// Séries da ficha: 1..12, reps numérico-ou-vazio, peso número-ou-null.
function seriesValidas(v: unknown): { repsAlvo: string | null; pesoAlvo: number | null }[] | null | undefined {
  if (v === undefined) return undefined; // não enviado
  if (!Array.isArray(v) || v.length < 1 || v.length > 12) return null;
  const out: { repsAlvo: string | null; pesoAlvo: number | null }[] = [];
  for (const s of v) {
    const o = s as { repsAlvo?: unknown; pesoAlvo?: unknown };
    const reps = o.repsAlvo == null || o.repsAlvo === "" ? null : String(o.repsAlvo);
    const peso = o.pesoAlvo == null || o.pesoAlvo === "" ? null : Number(o.pesoAlvo);
    if (peso !== null && !Number.isFinite(peso)) return null;
    out.push({ repsAlvo: reps, pesoAlvo: peso });
  }
  return out;
}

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
    let dias: number[] | undefined;
    if (body.diasSemana !== undefined) {
      const d = diasValidos(body.diasSemana);
      if (!d) return reply.code(400).send({ error: "diasSemana inválido (inteiros 0–6)" });
      dias = d;
    }
    if (body.treinoId !== undefined && typeof body.treinoId !== "string") return reply.code(400).send({ error: "treinoId inválido" });
    const r = await rotinasDb.criar(req.usuario!.id, { id: body.id, nome: body.nome.trim(), treinoId: body.treinoId, posicao: body.posicao, diasSemana: dias });
    if (!r) return reply.code(404).send({ error: "treino não encontrado" });
    return reply.code(201).send(r);
  });

  app.patch("/api/v1/rotinas/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { nome?: string; posicao?: number; diasSemana?: number[] };
    if (body.nome !== undefined && !body.nome.trim()) return reply.code(400).send({ error: "nome não pode ser vazio" });
    let dias: number[] | undefined;
    if (body.diasSemana !== undefined) {
      const d = diasValidos(body.diasSemana);
      if (!d) return reply.code(400).send({ error: "diasSemana inválido (inteiros 0–6)" });
      dias = d;
    }
    const r = await rotinasDb.atualizar(req.usuario!.id, id, { nome: body.nome?.trim(), posicao: body.posicao, diasSemana: dias });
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
    const series = seriesValidas((body as { series?: unknown }).series);
    if (series === null) return reply.code(400).send({ error: "series inválido (1 a 12, peso numérico)" });
    try {
      // rotina de outro dono (ou inexistente) => nada inserido => 404.
      const ok = await rotinasDb.adicionarExercicio(req.usuario!.id, id, { ...(body as RotinaExercicioInput), series: series ?? undefined });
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
    const series = seriesValidas((body as { series?: unknown }).series);
    if (series === null) return reply.code(400).send({ error: "series inválido (1 a 12, peso numérico)" });
    const ok = await rotinasDb.atualizarExercicio(req.usuario!.id, id, { ...body, series: series ?? undefined });
    if (!ok) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });

  app.delete("/api/v1/rotina-exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await rotinasDb.removerExercicio(req.usuario!.id, id))) return reply.code(404).send({ error: "vínculo não encontrado" });
    return reply.code(204).send();
  });

  app.patch("/api/v1/rotinas/:id/ordem", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ordem = (req.body as { ordem?: unknown }).ordem;
    if (!Array.isArray(ordem) || ordem.some((x) => typeof x !== "string")) {
      return reply.code(400).send({ error: "ordem deve ser uma lista de ids" });
    }
    const ok = await rotinasDb.reordenar(req.usuario!.id, id, ordem as string[]);
    if (!ok) return reply.code(404).send({ error: "rotina não encontrada ou ordem inválida" });
    return reply.code(204).send();
  });
}
