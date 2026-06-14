import type { FastifyInstance } from "fastify";
import type { PerfilInput } from "@hercules/shared";
import * as perfilDb from "../db/perfil.js";

export async function perfilRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/perfil", async () => perfilDb.buscar());

  app.put("/api/v1/perfil", async (req) => {
    const b = (req.body ?? {}) as PerfilInput;
    return perfilDb.salvar({ pesoKg: b.pesoKg ?? null, alturaCm: b.alturaCm ?? null, objetivo: b.objetivo ?? null });
  });
}
