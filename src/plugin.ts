import {
  definePlugin,
  runPrismaMigration,
  type PluginAppCtx,
  type PluginDb,
} from "@abinest/plugin-sdk-server";

import { createKeyedQueue } from "./poll-queue.ts";
import { createPollRouteContext } from "./routes/context.ts";
import { createPollRoute } from "./routes/create-poll.ts";
import { getStateRoute } from "./routes/get-state.ts";
import { getVotersRoute } from "./routes/get-voters.ts";
import { postCloseRoute } from "./routes/post-close.ts";
import { postVoteRoute } from "./routes/post-vote.ts";

import type { PrismaClient } from "./generated/prisma/client.js";

export interface PollPluginOptions {
  now?: () => Date;
}

export function createPollPluginPlugin(
  createPrisma: (db: PluginDb) => PrismaClient,
  options: PollPluginOptions = {},
) {
  const now = options.now ?? (() => new Date());
  const queued = createKeyedQueue();
  let prisma: PrismaClient | undefined;

  function db(): PrismaClient {
    if (!prisma) {
      throw new Error("poll-plugin prisma is not started");
    }
    return prisma;
  }

  return definePlugin({
    async start(app: PluginAppCtx) {
      await runPrismaMigration(app);
      prisma = createPrisma(app.db);

      const ctx = createPollRouteContext({ app, now, db, queued });
      app.routes.register(createPollRoute(ctx));
      app.routes.register(getStateRoute(ctx));
      app.routes.register(postVoteRoute(ctx));
      app.routes.register(postCloseRoute(ctx));
      app.routes.register(getVotersRoute(ctx));
    },
    async stop() {
      await prisma?.$disconnect();
      prisma = undefined;
    },
  });
}
