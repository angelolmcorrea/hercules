import type { FastifyInstance } from "fastify";
import type { LoginInput, SessaoAtual, TrocarSenhaInput } from "@hercules/shared";
import { abrirSessao, clientIp, cookieLimpo, COOKIE_NOME, lerBearer, lerCookie } from "../lib/auth.js";
import { normalizarEmail } from "../lib/conta-regras.js";
import { erroDaSenhaNova, gastarTempoDeSenha, hashSenha, verificarSenha } from "../lib/senha.js";
import { checarLimite, registrarFalha, registrarSucesso } from "../lib/rate-limit.js";
import { atualizarDaConta } from "../db/assinaturas.js";
import { obterPlano } from "../db/plano.js";
import { motivoDaFalha } from "./assinatura.js";
import * as usuariosDb from "../db/usuarios.js";

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/login", async (req, reply) => {
    const body = (req.body ?? {}) as Partial<LoginInput>;
    const login = typeof body.usuario === "string" ? body.usuario.trim() : "";
    const senha = typeof body.senha === "string" ? body.senha.slice(0, 128) : "";
    const agora = Date.now();
    const ip = clientIp(req);
    // Por conta E conexão: no 4G muita gente divide o mesmo IP, e um erro alheio não pode bloquear.
    const chaveConta = `login:${ip}|${login.toLowerCase().slice(0, 254)}`;
    const chaveIp = `login-ip:${ip}`;
    for (const chave of [chaveConta, chaveIp]) {
      const lim = checarLimite(chave, agora);
      if (!lim.permitido) {
        reply.header("retry-after", String(lim.esperaSeg ?? 60));
        return reply.code(429).send({ error: "muitas tentativas; tente novamente em alguns minutos" });
      }
    }
    const email = normalizarEmail(login);
    const u = email ? await usuariosDb.buscarPorEmail(email) : login ? await usuariosDb.buscarPorUsuario(login) : null;
    let certo = false;
    if (u?.senha_hash) certo = await verificarSenha(senha, u.senha_hash);
    else await gastarTempoDeSenha(senha);
    if (!u || !certo) {
      registrarFalha(chaveConta, agora, 5);
      registrarFalha(chaveIp, agora, 50);
      return reply.code(401).send({ error: "usuário ou senha incorretos" });
    }
    registrarSucesso(chaveConta);
    return abrirSessao(reply, u.id);
  });

  app.post("/api/v1/logout", async (req, reply) => {
    const token = lerCookie(req.headers.cookie, COOKIE_NOME) ?? lerBearer(req.headers.authorization);
    if (token) await usuariosDb.apagarSessao(token);
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  });

  app.get("/api/v1/auth/check", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    await atualizarDaConta(req.usuario.id, (e) => req.log.warn(motivoDaFalha(e), "assinatura não consultada"));
    const [plano, playContaId] = await Promise.all([obterPlano(req.usuario.id), usuariosDb.buscarPlayConta(req.usuario.id)]);
    return { ...req.usuario, plano, playContaId } satisfies SessaoAtual;
  });

  app.post("/api/v1/conta/senha", async (req, reply) => {
    if (!req.usuario) return reply.code(401).send();
    const body = (req.body ?? {}) as Partial<TrocarSenhaInput>;
    const u = await usuariosDb.buscarPorId(req.usuario.id);
    if (u && !u.senha_hash) return reply.code(422).send({ error: "sua conta entra com o Google e não tem senha" });
    if (!u?.senha_hash || !body.senhaAtual || !(await verificarSenha(body.senhaAtual, u.senha_hash))) {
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
