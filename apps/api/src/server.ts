import { buildApp } from "./app.js";
import { config } from "./config.js";
import { limparVencidos } from "./db/codigos.js";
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
    // Apaga códigos, cadastros não concluídos e IPs de limite vencidos.
    const limpar = (): void => void limparVencidos().catch((e: unknown) => app.log.error(e));
    if (config.databaseUrl) { limpar(); setInterval(limpar, 60 * 60 * 1000); }
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
