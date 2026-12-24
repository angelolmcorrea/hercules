import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { TERMOS_VERSAO, type AceiteInput, type BoasVindasInput, type CadastroInput, type ConfirmarCodigoInput, type ExcluirContaInput, type LoginGoogleInput, type RedefinirSenhaInput } from "@hercules/shared";
import { config } from "../config.js";
import { abrirSessao, clientIp, cookieLimpo } from "../lib/auth.js";
import { normalizarEmail, normalizarNome } from "../lib/conta-regras.js";
import { emailCadastro, emailExclusao, emailJaTemConta, emailSemSenha, emailSenha } from "../lib/emails.js";
import type { DiasIniciais } from "../lib/fichas-iniciais.js";
import { lerTokenGoogle } from "../lib/google.js";
import { emailConfigurado, enviarEmail, type Email } from "../lib/mailer.js";
import { gerarNonce } from "../lib/nonce.js";
import { checarLimite, registrarFalha } from "../lib/rate-limit.js";
import { erroDaSenhaNova, hashSenha, verificarSenha } from "../lib/senha.js";
import * as codigos from "../db/codigos.js";
import * as contas from "../db/contas.js";
import { emTransacao } from "../db/pool.js";
import * as usuariosDb from "../db/usuarios.js";

const ORIGEM_APP = "https://localhost";
export const ROTAS_ABERTAS_CONTA = new Set([
  "/api/v1/cadastro", "/api/v1/cadastro/confirmar", "/api/v1/codigo/reenviar",
  "/api/v1/login/google", "/api/v1/login/google/nonce",
  "/api/v1/senha/codigo", "/api/v1/senha/redefinir",
  "/api/v1/conta/exclusao/codigo", "/api/v1/conta/exclusao/confirmar",
]);

const aceitou = (a: Partial<AceiteInput> | undefined): boolean => a?.maiorDe18ETermos === true && a.dadosSaudeELocal === true;
const CODIGO_INVALIDO = { error: "código incorreto ou vencido" };
const FECHADO = { error: "o cadastro ainda não está aberto", motivo: "cadastro-fechado" };

export async function contaRoutes(app: FastifyInstance): Promise<void> {
  // Sem segredo, códigos e nonces seriam falsificáveis.
  app.addHook("preHandler", async (req, reply) => {
    if (!config.contaSegredo && ROTAS_ABERTAS_CONTA.has(req.routeOptions.url ?? "")) return reply.code(503).send({ error: "indisponível no momento" });
  });

  // Fora da espera da resposta, para a demora não revelar se a conta existe. O log não leva o endereço.
  function enviarDepois(req: FastifyRequest, para: string, e: Email): void {
    void enviarEmail(para, e).catch((erro: unknown) => req.log.error({ codigo: (erro as { code?: string }).code }, "falha ao enviar e-mail"));
  }

  async function podeEnviar(req: FastifyRequest, reply: FastifyReply, f: codigos.Finalidade, email: string, enviado: boolean): Promise<boolean> {
    if (!emailConfigurado()) { reply.code(503).send({ error: "envio de e-mail indisponível no momento" }); return false; }
    const r = await codigos.reservarEnvio(f, email, clientIp(req), enviado);
    if (r === "ok") return true;
    if (r === "limite") reply.code(429).send({ error: "muitos pedidos de código; tente de novo amanhã" });
    else reply.code(503).send({ error: "não conseguimos enviar e-mails agora; tente mais tarde ou entre com o Google" });
    return false;
  }

  function lerCodigo(req: FastifyRequest, reply: FastifyReply): ConfirmarCodigoInput | null {
    const b = (req.body ?? {}) as Partial<ConfirmarCodigoInput>;
    const chave = `codigo-ip:${clientIp(req)}`;
    if (!checarLimite(chave, Date.now()).permitido) { reply.code(429).send({ error: "muitas tentativas; aguarde alguns minutos" }); return null; }
    if (typeof b.pedido !== "string" || typeof b.codigo !== "string" || !/^\d{6}$/.test(b.codigo)) { reply.code(422).send(CODIGO_INVALIDO); return null; }
    return { pedido: b.pedido, codigo: b.codigo };
  }
  function codigoErrado(req: FastifyRequest, reply: FastifyReply): FastifyReply {
    registrarFalha(`codigo-ip:${clientIp(req)}`, Date.now(), 30);
    return reply.code(422).send(CODIGO_INVALIDO);
  }

  app.post("/api/v1/cadastro", async (req, reply) => {
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    const b = (req.body ?? {}) as Partial<CadastroInput>;
    const nome = normalizarNome(b.nome), email = normalizarEmail(b.email);
    if (!nome) return reply.code(422).send({ error: "informe seu nome (até 60 caracteres)" });
    if (!email) return reply.code(422).send({ error: "e-mail inválido" });
    const erroSenha = erroDaSenhaNova(b.senha);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    if (!aceitou(b)) return reply.code(422).send({ error: "é preciso aceitar os termos e o uso dos dados" });
    if (!(await podeEnviar(req, reply, "cadastro", email, true))) return reply;
    const senhaHash = await hashSenha(b.senha!); // antes da busca: mesmo tempo nos dois casos
    const existente = await usuariosDb.buscarPorEmail(email);
    let pedido = codigos.novoPedido();
    let msg = emailJaTemConta(existente?.metodo === "google");
    if (!existente) {
      const novo = await codigos.criarPedido("cadastro", email, { nome, senhaHash, termosVersao: TERMOS_VERSAO });
      pedido = novo.pedido;
      msg = emailCadastro(novo.codigo);
    }
    try { await enviarEmail(email, msg); } catch (e) {
      req.log.error({ codigo: (e as { code?: string }).code }, "falha ao enviar e-mail");
      return reply.code(502).send({ error: "não conseguimos enviar o e-mail; tente de novo" });
    }
    return reply.code(202).send({ pedido });
  });

  app.post("/api/v1/cadastro/confirmar", async (req, reply) => {
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    let id: string | null;
    try {
      id = await codigos.usarCodigo("cadastro", b.pedido, b.codigo, (c, r) =>
        contas.criarConta(c, { metodo: "email", nome: r.nome!, email: r.email, senhaHash: r.senha_hash!, termosVersao: r.termos_versao! }));
    } catch (e) {
      if (!contas.ehDuplicado(e)) throw e;
      id = null; // o e-mail virou conta por outro caminho enquanto o código esperava
    }
    if (!id) return codigoErrado(req, reply);
    return abrirSessao(reply, id);
  });

  app.post("/api/v1/codigo/reenviar", async (req, reply) => {
    const { pedido } = (req.body ?? {}) as { pedido?: unknown };
    const p = typeof pedido === "string" ? await codigos.buscarPedido(pedido) : null;
    if (p && emailConfigurado() && (await codigos.reservarEnvio(p.finalidade, p.email, clientIp(req), true)) === "ok") {
      const codigo = await codigos.trocarCodigo(pedido as string);
      const msg = { cadastro: emailCadastro, senha: emailSenha, exclusao: emailExclusao }[p.finalidade];
      if (codigo) enviarDepois(req, p.email, msg(codigo));
    }
    return reply.code(202).send({});
  });

  app.get("/api/v1/login/google/nonce", async () => ({ nonce: gerarNonce(config.contaSegredo, Date.now()) }));

  app.post("/api/v1/login/google", async (req, reply) => {
    const b = (req.body ?? {}) as Partial<LoginGoogleInput>;
    const g = await lerTokenGoogle(b.idToken);
    if (!g) return reply.code(401).send({ error: "não foi possível confirmar sua conta Google" });
    const invalido = { error: "essa entrada já foi usada; tente de novo" };
    const conta = await usuariosDb.buscarPorGoogle(g.googleId);
    if (conta) {
      const ok = await emTransacao((c) => contas.gastarNonce(c, g.nonce));
      return ok ? abrirSessao(reply, conta.id) : reply.code(401).send(invalido);
    }
    if (await usuariosDb.buscarPorEmail(g.email)) return reply.code(409).send({ error: "essa conta entra com e-mail e senha", motivo: "outro-metodo" });
    if (!config.cadastroAberto) return reply.code(403).send(FECHADO);
    if (req.headers.origin !== ORIGEM_APP) return reply.code(409).send({ error: "crie sua conta no app Android", motivo: "so-no-app" });
    if (!aceitou(b.aceite)) return reply.code(409).send({ error: "falta aceitar os termos", motivo: "aceite" });
    try {
      const id = await emTransacao(async (c) =>
        (await contas.gastarNonce(c, g.nonce)) ? contas.criarConta(c, { metodo: "google", nome: g.nome, email: g.email, googleId: g.googleId, termosVersao: TERMOS_VERSAO }) : null);
      return id ? abrirSessao(reply, id) : reply.code(401).send(invalido);
    } catch (e) {
      if (contas.ehDuplicado(e)) return reply.code(409).send({ error: "essa conta já existe; tente entrar de novo", motivo: "outro-metodo" });
      throw e;
    }
  });

  // Recuperação e exclusão respondem igual com ou sem conta.
  async function pedirCodigo(req: FastifyRequest, reply: FastifyReply, f: "senha" | "exclusao"): Promise<FastifyReply> {
    const email = normalizarEmail((req.body as { email?: unknown } | null)?.email);
    if (!email) return reply.code(422).send({ error: "e-mail inválido" });
    const u = await usuariosDb.buscarPorEmail(email);
    if (!(await podeEnviar(req, reply, f, email, u !== null))) return reply;
    let pedido = codigos.novoPedido();
    if (u && f === "senha" && u.metodo === "google") enviarDepois(req, email, emailSemSenha());
    else if (u) {
      const novo = await codigos.criarPedido(f, email);
      pedido = novo.pedido;
      enviarDepois(req, email, f === "senha" ? emailSenha(novo.codigo) : emailExclusao(novo.codigo));
    }
    return reply.code(202).send({ pedido });
  }
  app.post("/api/v1/senha/codigo", (req, reply) => pedirCodigo(req, reply, "senha"));
  app.post("/api/v1/conta/exclusao/codigo", (req, reply) => pedirCodigo(req, reply, "exclusao"));

  app.post("/api/v1/senha/redefinir", async (req, reply) => {
    const senhaNova = (req.body as Partial<RedefinirSenhaInput> | null)?.senhaNova;
    const erroSenha = erroDaSenhaNova(senhaNova);
    if (erroSenha) return reply.code(422).send({ error: erroSenha });
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    const hash = await hashSenha(senhaNova!);
    const id = await codigos.usarCodigo("senha", b.pedido, b.codigo, async (c, r) => {
      const { rows } = await c.query<{ id: string }>(`UPDATE usuarios SET senha_hash = $2 WHERE email = $1 AND metodo = 'email' RETURNING id`, [r.email, hash]);
      if (!rows[0]) return null;
      await c.query(`DELETE FROM sessoes_auth WHERE usuario_id = $1`, [rows[0].id]);
      return rows[0].id;
    });
    if (!id) return codigoErrado(req, reply);
    return abrirSessao(reply, id);
  });

  async function excluir(reply: FastifyReply, id: string): Promise<FastifyReply> {
    if ((await contas.excluirConta(id)) === "ultimo-admin") return reply.code(422).send({ error: "a conta do último admin não pode ser excluída" });
    reply.header("set-cookie", cookieLimpo());
    return reply.code(204).send();
  }

  app.post("/api/v1/conta/exclusao/confirmar", async (req, reply) => {
    const b = lerCodigo(req, reply);
    if (!b) return reply;
    const id = await codigos.usarCodigo("exclusao", b.pedido, b.codigo, async (c, r) =>
      (await c.query<{ id: string }>(`SELECT id FROM usuarios WHERE email = $1`, [r.email])).rows[0]?.id ?? null);
    return id ? excluir(reply, id) : codigoErrado(req, reply);
  });

  app.delete("/api/v1/conta", async (req, reply) => {
    const b = (req.body ?? {}) as Partial<ExcluirContaInput>;
    const u = (await usuariosDb.buscarPorId(req.usuario!.id))!;
    const chave = `excluir:${u.id}`;
    if (!checarLimite(chave, Date.now()).permitido) return reply.code(429).send({ error: "muitas tentativas; aguarde alguns minutos" });
    let certo = false;
    if (u.senha_hash) certo = typeof b.senha === "string" && (await verificarSenha(b.senha.slice(0, 128), u.senha_hash));
    else {
      const g = await lerTokenGoogle(b.idToken);
      certo = g?.googleId === u.google_id && (await emTransacao((c) => contas.gastarNonce(c, g!.nonce)));
    }
    if (!certo) {
      registrarFalha(chave, Date.now(), 5);
      return reply.code(401).send({ error: u.senha_hash ? "senha incorreta" : "não foi possível confirmar sua conta Google" });
    }
    return excluir(reply, u.id);
  });

  app.post("/api/v1/conta/boas-vindas", async (req, reply) => {
    const { dias } = (req.body ?? {}) as Partial<BoasVindasInput>;
    if (dias !== null && ![2, 3, 4].includes(dias as number)) return reply.code(422).send({ error: "escolha 2, 3 ou 4 dias" });
    await contas.concluirBoasVindas(req.usuario!.id, dias as DiasIniciais | null);
    return reply.code(204).send();
  });
}
