import { buildApp } from "./app.js";
import { config } from "./config.js";
import { enviarVencidos } from "./db/rest.js";

const app = buildApp();

app
  .listen({ port: config.port, host: "0.0.0.0" })
  .then((addr) => {
    app.log.info(`Hércules API ouvindo em ${addr}`);
    // Worker do descanso: dispara o Web Push dos descansos vencidos a cada 2s.
    setInterval(() => {
      void enviarVencidos().catch((e: unknown) => app.log.error(e));
    }, 2000);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
