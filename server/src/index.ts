import { app } from "./app";
import { env } from "./env";
import { logger } from "./utils/logger";

app.listen(env.port, () => {
  logger.info(`Serwer nasłuchuje na porcie ${env.port}`);
});
