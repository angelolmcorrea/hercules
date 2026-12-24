import { ulid } from "ulid";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { CriarUsuarioInput } from "@hercules/shared";
import { erroDaSenhaNova, hashSenha } from "../lib/senha.js";
import { excluirConta } from "../db/contas.js";
import * as usuariosDb from "../db/usuarios.js";

const RE_USUARIO = /^[a-z0-9._-]{2,32}$/;

function exigeAdmin(req: FastifyRequest, reply: FastifyReply): boolean {
  if (!req.usuario?.admin) { reply.code(403).send({ error: "apenas admin" }); return false; }
  return true;
}

export async function usuariosRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/usuarios", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    return usuariosDb.listar();
  });

  app.post("/api/v1/usuarios", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const body = (req.body ?? {}) as Partial<CriarUsuarioInput>;
    const usuario = (body.usuario ?? "").toLowerCase().trim();
    if (!RE_USUARIO.test(usuario)) return reply.code(422).send({ error: "usuário inválido (a-z, 0-9, . _ -, 2–32)" });
    const erroSenha = erroDaSenhaNova(body.senha);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    if (await usuariosDb.buscarPorUsuario(usuario)) return reply.code(409).send({ error: "usuário já existe" });
    const u = await usuariosDb.criar(ulid(), usuario, await hashSenha(body.senha!), body.admin === true);
    return reply.code(201).send(u);
  });

  app.delete("/api/v1/usuarios/:id", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    if (id === req.usuario!.id) return reply.code(422).send({ error: "não dá pra excluir a si mesmo" });
    const alvo = await usuariosDb.buscarPorId(id);
    if (!alvo) return reply.code(404).send({ error: "usuário não encontrado" });
    if ((await excluirConta(id)) === "ultimo-admin") return reply.code(422).send({ error: "não dá pra excluir o último admin" });
    return reply.code(204).send();
  });

  app.post("/api/v1/usuarios/:id/senha", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { senhaNova?: string };
    const erroSenha = erroDaSenhaNova(body.senhaNova);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    const alvo = await usuariosDb.buscarPorId(id);
    if (alvo?.metodo === "google") return reply.code(422).send({ error: "essa conta entra com o Google e não tem senha" });
    if (!(await usuariosDb.definirSenha(id, await hashSenha(body.senhaNova!)))) return reply.code(404).send({ error: "usuário não encontrado" });
    await usuariosDb.apagarSessoesDoUsuario(id);
    return reply.code(204).send();
  });

  app.patch("/api/v1/usuarios/:id", async (req, reply) => {
    if (!exigeAdmin(req, reply)) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { admin?: boolean };
    if (typeof body.admin !== "boolean") return reply.code(422).send({ error: "admin (bool) obrigatório" });
    const alvo = await usuariosDb.buscarPorId(id);
    if (!alvo) return reply.code(404).send({ error: "usuário não encontrado" });
    if (alvo.admin && !body.admin && (await usuariosDb.contarAdmins()) <= 1) return reply.code(422).send({ error: "não dá pra rebaixar o último admin" });
    await usuariosDb.definirAdmin(id, body.admin);
    return reply.code(204).send();
  });
}
