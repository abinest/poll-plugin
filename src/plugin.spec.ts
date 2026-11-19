import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type PluginAppCtx,
  type PluginCommand,
  type PluginRoute,
} from "@abinest/plugin-sdk-server";

import type { PrismaClient } from "./generated/prisma/client.js";
import { createPollPluginPlugin } from "./plugin.ts";

const noopLog = {
  info() {
    return;
  },
  warn() {
    return;
  },
  error() {
    return;
  },
};

async function startPlugin() {
  const sends: { roomId: string; body: string }[] = [];
  const routes: PluginRoute[] = [];
  const commands: PluginCommand[] = [];
  const created: unknown[] = [];
  const prisma = {
    pollPluginEntry: {
      create: async (args: { data: unknown }) => {
        created.push(args.data);
        return args.data;
      },
    },
    $disconnect: async () => undefined,
  } as unknown as PrismaClient;
  const plugin = createPollPluginPlugin(() => prisma);
  const app: PluginAppCtx = {
    pluginId: "poll-plugin",
    version: "0.0.1",
    root: "/plugins/poll-plugin",
    db: {
      url: "postgresql://abinest:abinest@127.0.0.1:5432/abinest?schema=p_poll_plugin",
      schema: "p_poll_plugin",
      migrate: false,
    },
    log: noopLog,
    routes: {
      register(route) {
        routes.push(route);
      },
    },
    commands: {
      register(command) {
        commands.push(command);
      },
    },
    messages: {
      send(input) {
        sends.push(input);
        return input;
      },
    },
  };
  await plugin.start(app);
  return {
    plugin,
    routes,
    commands,
    sends,
    created,
  };
}

const command = {
  name: "poll-plugin",
  args: "there",
  roomId: "room-1",
  messageId: "msg-1",
  userId: "user-1",
};

describe("poll-plugin", () => {
  it("answers GET /ping with the session user id", async () => {
    const { routes } = await startPlugin();
    const ping = routes.find((route) => route.method === "GET" && route.path === "/ping");
    assert.ok(ping);
    assert.equal(ping.auth, "session");
    const result = await ping.handle({
      auth: { user: { userId: "user-1", email: "ada@example.com", role: "USER" } },
      query: {},
      body: {},
    });
    assert.deepEqual(result, { userId: "user-1" });
  });

  it("throws when the session route has no user", async () => {
    const { routes } = await startPlugin();
    const ping = routes.find((route) => route.path === "/ping");
    assert.ok(ping);
    await assert.rejects(async () => ping.handle({ auth: { user: null }, query: {}, body: {} }));
  });

  it("replies to the poll-plugin command in the room", async () => {
    const { commands, sends } = await startPlugin();
    const handler = commands.find((entry) => entry.name === "poll-plugin");
    assert.ok(handler);
    await handler.handle(command);
    assert.deepEqual(sends, [{ roomId: "room-1", body: "Poll Plugin received: there" }]);
  });

  it("stores the call before replying", async () => {
    const { commands, sends, created } = await startPlugin();
    const handler = commands.find((entry) => entry.name === "poll-plugin");
    assert.ok(handler);
    await handler.handle(command);
    assert.deepEqual(created, [{ userId: "user-1", args: "there" }]);
    assert.equal(sends.length, 1);
  });
});
