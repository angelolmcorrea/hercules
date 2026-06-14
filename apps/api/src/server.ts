import { buildApp } from "./app.js";
import { config } from "./config.js";

const app = buildApp();

app
  .listen({ port: config.port, host: "0.0.0.0" })
  .then((addr) => app.log.info(`Hércules API ouvindo em ${addr}`))
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
