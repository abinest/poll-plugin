import { createPollPluginPrisma } from "./db.js";
import { createPollPluginPlugin } from "./plugin.js";

export { createPollPluginPrisma } from "./db.js";
export { createPollPluginPlugin } from "./plugin.js";

export default createPollPluginPlugin(createPollPluginPrisma);
