import type { FastifyInstance } from "fastify";
import type { TreinoInput } from "@hercules/shared";
import { ehDuplicado } from "../db/contas.js";
import * as treinosDb from "../db/treinos.js";

const NOME_MAX = 60;
// undefined = não veio; null = inválido.
function lerNome(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  const nome = typeof v === "string" ? v.trim() : "";
  return nome && nome.length <= NOME_MAX ? nome : null;
}
const NOME_INVALIDO = { error: `nome deve ter de 1 a ${NOME_MAX} letras` };
const NAO_ACHOU = { error: "treino não encontrado" };

export async function treinosRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/treinos", async (req) => treinosDb.listar(req.usuario!.id));

  app.post("/api/v1/treinos", async (req, reply) => {
    const body = (req.body ?? {}) as Partial<TreinoInput>;
    if (typeof body.id !== "string" || !body.id) return reply.code(400).send({ error: "id é obrigatório" });
    const nome = lerNome(body.nome);
    if (nome === null) return reply.code(400).send(NOME_INVALIDO);
    try {
      return reply.code(201).send(await treinosDb.criar(req.usuario!.id, body.id, nome));
    } catch (e) {
      if (ehDuplicado(e)) return reply.code(409).send({ error: "este treino já existe" });
      throw e;
    }
  });

  app.patch("/api/v1/treinos/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const nome = lerNome((req.body as { nome?: unknown } | null)?.nome);
    if (!nome) return reply.code(400).send(NOME_INVALIDO);
    return (await treinosDb.renomear(req.usuario!.id, id, nome)) ?? reply.code(404).send(NAO_ACHOU);
  });

  app.post("/api/v1/treinos/:id/ativar", async (req, reply) => {
    const { id } = req.params as { id: string };
    return (await treinosDb.ativar(req.usuario!.id, id)) ?? reply.code(404).send(NAO_ACHOU);
  });

  app.delete("/api/v1/treinos/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await treinosDb.apagar(req.usuario!.id, id);
    if (r === "inexistente") return reply.code(404).send(NAO_ACHOU);
    if (r === "ativo") return reply.code(409).send({ error: "ative outro treino antes de apagar este" });
    return reply.code(204).send();
  });
}
