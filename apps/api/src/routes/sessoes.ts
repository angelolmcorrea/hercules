import type { FastifyInstance } from "fastify";
import type { CriarSessaoHistoricoInput, IniciarSessaoInput, NovaSerieInput, NovoExercicioSessaoInput, SincronizarSessaoInput } from "@hercules/shared";
import { exigirCompleto } from "../db/plano.js";
import * as sessoesDb from "../db/sessoes.js";

export async function sessoesRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/sessoes", async (req, reply) => {
    const body = req.body as Partial<IniciarSessaoInput>;
    if (!body?.id || !body.rotinaId) return reply.code(400).send({ error: "id e rotinaId são obrigatórios" });
    const s = await sessoesDb.iniciarOuRetomar(req.usuario!.id, body.id, body.rotinaId);
    if (!s) return reply.code(404).send({ error: "rotina não encontrada" });
    return reply.code(201).send(s);
  });

  // Registrar um treino passado direto no histórico (já concluído, na data informada).
  app.post("/api/v1/sessoes/historico", async (req, reply) => {
    const body = req.body as Partial<CriarSessaoHistoricoInput>;
    if (!body?.id || !body.rotinaId || !body.data) return reply.code(400).send({ error: "id, rotinaId e data são obrigatórios" });
    const s = await sessoesDb.criarConcluida(req.usuario!.id, body.id, body.rotinaId, body.data);
    if (!s) return reply.code(404).send({ error: "rotina não encontrada" });
    return reply.code(201).send(s);
  });

  app.get("/api/v1/sessao-ativa", async (req, reply) => {
    const s = await sessoesDb.buscarAtiva(req.usuario!.id);
    if (!s) return reply.code(204).send();
    return s;
  });

  app.get("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const s = await sessoesDb.buscar(req.usuario!.id, id);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada" });
    return s;
  });

  // PUT /api/v1/sessoes/:id — sincroniza sessão criada offline (idempotente)
  app.put("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<SincronizarSessaoInput>;
    if (!body?.rotinaId || !body.rotinaNome || !Array.isArray(body.series)) {
      return reply.code(400).send({ error: "rotinaId, rotinaNome e series são obrigatórios" });
    }
    const s = await sessoesDb.sincronizar(req.usuario!.id, id, body as SincronizarSessaoInput);
    if (!s) return reply.code(404).send({ error: "não foi possível sincronizar" });
    return s;
  });

  app.patch("/api/v1/series/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { peso?: number | null; reps?: number | null; rpe?: number | null; aquecimento?: boolean; concluida?: boolean };
    const ok = await sessoesDb.atualizarSerie(req.usuario!.id, id, body);
    if (!ok) return reply.code(404).send({ error: "série não encontrada" });
    return reply.code(204).send();
  });

  // POST /api/v1/sessoes/:sessaoId/series — adiciona série à execução (idempotente; bump da ficha)
  app.post("/api/v1/sessoes/:sessaoId/series", async (req, reply) => {
    const { sessaoId } = req.params as { sessaoId: string };
    const body = req.body as Partial<NovaSerieInput>;
    if (!body?.serieId || !body.rotinaExercicioId || !body.exercicioId) {
      return reply.code(400).send({ error: "serieId, rotinaExercicioId e exercicioId são obrigatórios" });
    }
    const s = await sessoesDb.adicionarSerie(req.usuario!.id, sessaoId, body as NovaSerieInput);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });

  // POST /api/v1/sessoes/:sessaoId/exercicios — adiciona um exercício com a sessão em andamento (persiste na ficha)
  app.post("/api/v1/sessoes/:sessaoId/exercicios", async (req, reply) => {
    const { sessaoId } = req.params as { sessaoId: string };
    const body = req.body as Partial<NovoExercicioSessaoInput>;
    if (!body?.rotinaExercicioId || !body.exercicioId) {
      return reply.code(400).send({ error: "rotinaExercicioId e exercicioId são obrigatórios" });
    }
    const s = await sessoesDb.adicionarExercicioSessao(req.usuario!.id, sessaoId, body as NovoExercicioSessaoInput);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada, sem ficha viva, ou exercício inexistente" });
    return s;
  });

  // DELETE /api/v1/sessoes/:sessaoId/series/:serieId — remove série da execução (idempotente; decrementa ficha)
  app.delete("/api/v1/sessoes/:sessaoId/series/:serieId", async (req, reply) => {
    const { sessaoId, serieId } = req.params as { sessaoId: string; serieId: string };
    const s = await sessoesDb.removerSerie(req.usuario!.id, sessaoId, serieId);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });

  // PATCH /api/v1/sessoes/:id/ordem — reordena exercícios da execução (reflete na ficha)
  app.patch("/api/v1/sessoes/:id/ordem", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ordem = (req.body as { ordem?: unknown }).ordem;
    if (!Array.isArray(ordem) || ordem.some((x) => typeof x !== "string")) {
      return reply.code(400).send({ error: "ordem deve ser uma lista de ids" });
    }
    const s = await sessoesDb.reordenarSessao(req.usuario!.id, id, ordem as string[]);
    if (!s) return reply.code(404).send({ error: "sessão não encontrada ou não está em andamento" });
    return s;
  });

  app.post("/api/v1/sessoes/:id/concluir", async (req, reply) => {
    const { id } = req.params as { id: string };
    const resumo = await sessoesDb.concluir(req.usuario!.id, id);
    if (!resumo) return reply.code(404).send({ error: "sessão não encontrada" });
    return resumo;
  });

  app.delete("/api/v1/sessoes/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await sessoesDb.descartar(req.usuario!.id, id))) return reply.code(404).send({ error: "sessão não encontrada" });
    return reply.code(204).send();
  });

  // Remover um treino concluído do histórico (apaga em cascata as séries).
  app.delete("/api/v1/sessoes/:id/historico", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await sessoesDb.removerDoHistorico(req.usuario!.id, id))) return reply.code(404).send({ error: "treino não encontrado" });
    return reply.code(204).send();
  });

  app.get("/api/v1/exercicios/:id/historico", async (req) => {
    await exigirCompleto(req.usuario!.id); // mesma informação dos gráficos
    const { id } = req.params as { id: string };
    return sessoesDb.historicoExercicio(req.usuario!.id, id);
  });

  app.get("/api/v1/sessoes", async (req) => sessoesDb.listarConcluidas(req.usuario!.id));

  // GET /api/v1/cargas-recentes — última carga por exercício (todas as fichas) p/ montar sessão offline
  app.get("/api/v1/cargas-recentes", async (req) => sessoesDb.cargasRecentes(req.usuario!.id));
}
