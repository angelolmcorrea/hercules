import { defineConfig } from "tsup";

// @hercules/shared não emite JS (build = só typecheck; consumido como .ts). Antes
// a API só importava TIPOS dele (apagados em runtime), então externalizar bastava.
// A fatia 5 importa CÓDIGO do shared (haversine/pace), então precisamos empacotá-lo
// no bundle — senão `node dist/server.js` quebra com ERR_MODULE_NOT_FOUND.
export default defineConfig({
  entry: ["src/server.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  noExternal: ["@hercules/shared"],
});
