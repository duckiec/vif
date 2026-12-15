import { createApp } from "./app.js";
import { loadRootEnv, resolveApiConfig } from "./env.js";

loadRootEnv();
const config = resolveApiConfig();
const app = await createApp();
app.enableShutdownHooks();
await app.listen(config.port, config.host);
console.log(`[api] listening on http://${config.host}:${config.port}`);
