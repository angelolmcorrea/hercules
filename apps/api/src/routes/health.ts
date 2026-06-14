import type { FastifyInstance } from "fastify";
import type { HealthResponse } from "@hercules/shared";
import { pingDb } from "../db/pool.js";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (): Promise<HealthResponse> => ({
    status: "ok",
    service: "hercules-api",
    db: (await pingDb()) ? "up" : "down",
    timestamp: new Date().toISOString(),
  }));
}
