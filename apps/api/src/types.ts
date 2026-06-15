import "fastify";
import type { UsuarioAtual } from "@hercules/shared";
declare module "fastify" {
  interface FastifyRequest {
    usuario?: UsuarioAtual;
  }
}
