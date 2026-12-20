import { createApp } from "./app.js";
import { loadRootEnv, resolveApiConfig } from "./env.js";
import { createLogger } from "./observability/logger.js";

loadRootEnv();
const config = resolveApiConfig();
const logger = createLogger(config.observability);
const app = await createApp();
app.enableShutdownHooks();
await app.listen(config.port, config.host);
logger.info({ host: config.host, port: config.port }, "[api] listening");
