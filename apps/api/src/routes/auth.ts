import type { FastifyInstance } from "fastify";
import type { LoginInput, TrocarSenhaInput } from "@hercules/shared";
import { clientIp, cookieLimpo, cookieSessao, COOKIE_NOME, expiraEm, gerarToken, lerBearer, lerCookie } from "../lib/auth.js";
import { erroDaSenhaNova, hashSenha, verificarSenha } from "../lib/senha.js";
import { checarLimite, registrarFalha, registrarSucesso } from "../lib/rate-limit.js";
import * as usuariosDb from "../db/usuarios.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as Partial<LoginInput>;
    const ip = clientIp(req);
    const agora = Date.now();
    const lim = checarLimite(ip, agora);
    if (!lim.permitido) {
      reply.header("retry-after", String(lim.esperaSeg ?? 60));
      return reply.code(429).send({ error: "muitas tentativas; tente novamente em alguns minutos" });
    }
    const u = body.usuario ? await usuariosDb.buscarPorUsuario(body.usuario) : null;
    if (!u || !body.senha || !(await verificarSenha(body.senha, u.senha_hash))) {
      registrarFalha(ip, agora, 5);
      return reply.code(401).send({ error: "usuário ou senha incorretos" });
    }
    registrarSucesso(ip);
    const token = gerarToken();
    await usuariosDb.criarSessao(token, u.id, expiraEm());
    reply.header("set-cookie", cookieSessao(token));
    // Cookie serve o PWA (mesma origem); o corpo devolve o token também pro app
    // nativo (origem cruzada), que ignora o cookie e usa Authorization: Bearer.
    return reply.code(200).send({ token });
  });

  app.post("/api/v1/logout", async (req, reply) => {
    const token = lerCookie(req.headers.cookie, COOKIE_NOME) ?? lerBearer(req.headers.authorization);
    if (token) await usuariosDb.apagarSessao(token);
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  });

  app.get("/api/v1/auth/check", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    return { usuario: req.usuario.usuario, admin: req.usuario.admin };
  });

  app.post("/api/v1/conta/senha", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    const body = (req.body ?? {}) as Partial<TrocarSenhaInput>;
    const u = await usuariosDb.buscarPorId(req.usuario.id);
    if (!u || !body.senhaAtual || !(await verificarSenha(body.senhaAtual, u.senha_hash))) {
      return reply.code(401).send({ error: "senha atual incorreta" });
    }
    const erroSenha = erroDaSenhaNova(body.senhaNova);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    await usuariosDb.definirSenha(u.id, await hashSenha(body.senhaNova!));
    await usuariosDb.apagarSessoesDoUsuario(u.id);
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  });
}
