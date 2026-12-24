import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { config, isProd } from "./config.js";
import { healthRoutes } from "./routes/health.js";
import { pushRoutes } from "./routes/push.js";
import { exerciciosRoutes } from "./routes/exercicios.js";
import { rotinasRoutes } from "./routes/rotinas.js";
import { treinosRoutes } from "./routes/treinos.js";
import { assinaturaRoutes } from "./routes/assinatura.js";
import { RecusaPlano } from "./db/plano.js";
import { sessoesRoutes } from "./routes/sessoes.js";
import { corridasRoutes } from "./routes/corridas.js";
import { descansoRoutes } from "./routes/rest.js";
import { perfilRoutes } from "./routes/perfil.js";
import { usuariosRoutes } from "./routes/usuarios.js";
import { contaRoutes, ROTAS_ABERTAS_CONTA } from "./routes/conta.js";
import { authRoutes } from "./routes/auth.js";
import { resolverUsuario } from "./lib/auth.js";
import "./types.js";

export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger: isProd
      ? true
      : { transport: { target: "pino-pretty", options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" } } },
  });

  // methods explícito: o default do @fastify/cors é "GET,HEAD,POST" — PUT/PATCH/DELETE
  // ficam de fora do preflight. Isso é invisível na PWA (mesma origem, sem preflight),
  // mas o app nativo (capacitor://localhost -> domínio da API) é sempre cross-origin e
  // o navegador bloqueia esses métodos antes de saírem do device.
  app.register(cors, { origin: config.corsOrigin, credentials: true, methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] });

  // Auth por sessão (multiusuário): libera SPA/assets/mídia, login e check.
  // A decisão usa a rota casada pelo router (já decodificada), nunca req.url cru:
  // "/%61pi/..." chega na rota /api/... e não pode escapar do gate.
  // Rota não casada (undefined) segue para o 404.
  app.addHook("onRequest", async (req, reply) => {
    if (req.method === "OPTIONS") return;
    const rota = req.routeOptions.url;
    const aberto = !rota?.startsWith("/api/") || rota === "/api/v1/login" || rota === "/api/v1/auth/check" || ROTAS_ABERTAS_CONTA.has(rota);
    const usuario = await resolverUsuario(req);
    if (usuario) req.usuario = usuario;
    if (aberto) return;
    if (!usuario) return reply.code(401).send({ error: "não autenticado" });
  });

  app.setErrorHandler((e, _req, reply) =>
    e instanceof RecusaPlano ? reply.code(403).send({ error: e.message, motivo: e.motivo }) : reply.send(e));

  app.register(authRoutes);
  app.register(contaRoutes);
  app.register(healthRoutes);
  app.register(pushRoutes);
  app.register(exerciciosRoutes);
  app.register(rotinasRoutes);
  app.register(treinosRoutes);
  app.register(assinaturaRoutes);
  app.register(sessoesRoutes);
  app.register(corridasRoutes);
  app.register(descansoRoutes);
  app.register(perfilRoutes);
  app.register(usuariosRoutes);

  // Fotos de demonstração dos exercícios (catálogo seedado; entra na fatia 1).
  if (config.mediaExerciciosDir) {
    app.register(fastifyStatic, {
      root: path.resolve(config.mediaExerciciosDir),
      prefix: "/exercicios-media/",
      decorateReply: !config.webDistDir,
    });
  }

  // Em produção (VM) serve o build do front na mesma origem.
  if (config.webDistDir) {
    app.register(fastifyStatic, { root: path.resolve(config.webDistDir) });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api")) {
        return reply.sendFile("index.html");
      }
      return reply.code(404).send({ message: `Route ${req.method}:${req.url} not found`, error: "Not Found", statusCode: 404 });
    });
  }

  return app;
}
