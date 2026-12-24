import type { FastifyInstance } from "fastify";
import * as exerciciosDb from "../db/exercicios.js";
import * as evolucaoDb from "../db/evolucao.js";
import { exigirCompleto } from "../db/plano.js";
import { agregarPorSessao, calcularPR, type EvolucaoResponse, type PeriodoEvolucao } from "@hercules/shared";

export async function exerciciosRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/exercicios", async (req) => {
    const q = (req.query as { q?: string }).q?.trim();
    return exerciciosDb.listar(req.usuario!.id, q || undefined);
  });

  app.get("/api/v1/exercicios/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ex = await exerciciosDb.buscarPorId(req.usuario!.id, id);
    if (!ex) return reply.code(404).send({ error: "exercício não encontrado" });
    return ex;
  });

  app.post("/api/v1/exercicios", async (req, reply) => {
    const body = req.body as Partial<import("@hercules/shared").ExercicioInput>;
    if (!body?.id || !body.nome?.trim()) return reply.code(400).send({ error: "id e nome são obrigatórios" });
    const ex = await exerciciosDb.criarProprio(req.usuario!.id, {
      id: body.id,
      nome: body.nome.trim(),
      grupoMuscular: body.grupoMuscular ?? null,
      descansoPadraoSeg: body.descansoPadraoSeg,
    });
    return reply.code(201).send(ex);
  });

  app.get("/api/v1/exercicios/:id/evolucao", async (req): Promise<EvolucaoResponse> => {
    const { id } = req.params as { id: string };
    await exigirCompleto(req.usuario!.id);
    const raw = (req.query as { periodo?: string }).periodo;
    const periodo: PeriodoEvolucao = raw === "1m" || raw === "tudo" ? raw : "3m";
    const series = await evolucaoDb.buscarEvolucao(req.usuario!.id, id, periodo);
    return { pr: calcularPR(series), pontos: agregarPorSessao(series) };
  });
}
