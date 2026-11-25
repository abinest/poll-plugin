import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type PluginAppCtx,
  type PluginCommand,
  type PluginReqCtx,
  type PluginRoute,
} from "@abinest/plugin-sdk-server";

import type { PrismaClient } from "../src/generated/prisma/client.js";
import { createPollPluginPlugin } from "../src/plugin.ts";

interface PollRow {
  id: string;
  roomId: string;
  creatorId: string;
  question: string;
  multiple: boolean;
  maxChoices: number;
  anonymous: boolean;
  resultsVisibility: "ALWAYS" | "AFTER_VOTE" | "AFTER_CLOSE";
  allowChange: boolean;
  revision: number;
  closesAt: Date | null;
  closedAt: Date | null;
  options: { id: string; label: string; position: number }[];
}
interface VoteRow {
  id: string;
  pollId: string;
  optionId: string;
  userId: string;
  createdAt: Date;
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

/** In-memory stand-in for the few Prisma calls the store makes. `slow` delays vote writes per user. */
function memoryPrisma(slow: Record<string, number> = {}) {
  const polls = new Map<string, PollRow>();
  let votes: VoteRow[] = [];
  let seq = 0;
  const id = (prefix: string) => `${prefix}${++seq}`;

  const poll = {
    create: async ({
      data,
    }: {
      data: Record<string, unknown> & {
        options: { create: { label: string; position: number }[] };
      };
    }) => {
      const { options, ...rest } = data;
      const row = {
        ...rest,
        id: id("p"),
        revision: 0,
        closedAt: null,
        options: options.create.map((o) => ({ ...o, id: id("o") })),
      } as unknown as PollRow;
      polls.set(row.id, row);
      return { id: row.id };
    },
    findUnique: async ({ where }: { where: { id: string } }) => {
      const row = polls.get(where.id);
      return row ? structuredClone(row) : null;
    },
    update: async ({ where }: { where: { id: string } }) => {
      await tick();
      const row = polls.get(where.id);
      assert.ok(row);
      row.revision += 1;
      return { revision: row.revision };
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; closedAt: null; closesAt?: Date };
      data: { closedAt: Date };
    }) => {
      await tick();
      const row = polls.get(where.id);
      const matches =
        row &&
        row.closedAt === null &&
        (where.closesAt === undefined || row.closesAt?.getTime() === where.closesAt.getTime());
      if (!row || !matches) {
        return { count: 0 };
      }
      row.closedAt = data.closedAt;
      row.revision += 1;
      return { count: 1 };
    },
    deleteMany: async ({ where }: { where: { id: string } }) => {
      polls.delete(where.id);
      votes = votes.filter((v) => v.pollId !== where.id);
      return { count: 1 };
    },
  };

  const pollVote = {
    findMany: async ({
      where,
    }: {
      where: { pollId: string; userId?: string; optionId?: string };
    }) =>
      votes
        .filter(
          (v) =>
            v.pollId === where.pollId &&
            (where.userId === undefined || v.userId === where.userId) &&
            (where.optionId === undefined || v.optionId === where.optionId),
        )
        .map((v) => ({ ...v })),
    deleteMany: async ({ where }: { where: { pollId: string; userId: string } }) => {
      await new Promise((resolve) => setTimeout(resolve, slow[where.userId] ?? 0));
      votes = votes.filter((v) => !(v.pollId === where.pollId && v.userId === where.userId));
      return { count: 1 };
    },
    createMany: async ({
      data,
    }: {
      data: { pollId: string; optionId: string; userId: string }[];
    }) => {
      for (const d of data) {
        votes.push({ ...d, id: id("v"), createdAt: new Date() });
      }
      return { count: data.length };
    },
    groupBy: async ({ by, where }: { by: ["optionId" | "userId"]; where: { pollId: string } }) => {
      const rows = votes.filter((v) => v.pollId === where.pollId);
      const keys = [...new Set(rows.map((v) => v[by[0]]))];
      return keys.map((key) =>
        by[0] === "optionId"
          ? { optionId: key, _count: { _all: rows.filter((v) => v.optionId === key).length } }
          : { userId: key },
      );
    },
  };

  const tx = { poll, pollVote, pollOption: {} };
  const prisma = {
    ...tx,
    $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx),
    $disconnect: async () => undefined,
  } as unknown as PrismaClient;
  return { prisma, polls, votes: () => votes };
}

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

interface Published {
  kind: string;
  ref: string;
  data: { revision: number; counts: Record<string, number> | null; closedAt: string | null };
}

async function startPlugin(
  options: {
    slow?: Record<string, number>;
    failEmbedCreate?: boolean;
    failPublish?: boolean;
    slowFirstPublish?: boolean;
    now?: () => Date;
  } = {},
) {
  const routes: PluginRoute[] = [];
  const commands: PluginCommand[] = [];
  const created: { roomId: string; kind: string; ref: string }[] = [];
  const published: Published[] = [];
  const sends: unknown[] = [];
  let slowed = false;
  const memory = memoryPrisma(options.slow);
  const plugin = createPollPluginPlugin(() => memory.prisma, { now: options.now });
  const app: PluginAppCtx = {
    pluginId: "poll-plugin",
    version: "0.0.1",
    root: "/plugins/poll-plugin",
    db: { url: "postgresql://x", schema: "p_poll_plugin", migrate: false },
    log: noopLog,
    routes: { register: (route) => void routes.push(route) },
    commands: { register: (command) => void commands.push(command) },
    messages: {
      send(input) {
        sends.push(input);
        return input;
      },
    },
    embeds: {
      create: async (input) => {
        if (options.failEmbedCreate) {
          throw new Error("host rejected");
        }
        created.push(input);
        return { id: `e-${created.length}` };
      },
      publish: async (kind, ref, data) => {
        if (options.slowFirstPublish && published.length === 0 && !slowed) {
          slowed = true;
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
        if (options.failPublish) {
          throw new Error("host rejected publish");
        }
        published.push({ kind, ref, data: data as unknown as Published["data"] });
      },
    },
  };
  await plugin.start(app);
  const route = (method: string, path: string) => {
    const found = routes.find((r) => r.method === method && r.path === path);
    assert.ok(found, `${method} ${path}`);
    return found;
  };
  return { plugin, routes, commands, created, published, sends, memory, route };
}

function ctx(
  userId: string,
  extra: Partial<PluginReqCtx> & { body?: unknown; query?: unknown } = {},
): PluginReqCtx {
  return {
    auth: { user: { userId, email: `${userId}@example.com`, role: "USER" } },
    query: {},
    body: {},
    room: { id: "room-1", kind: "CHAT", archived: false },
    embed: null,
    ...extra,
  };
}

const embedFor = (ref: string) => ({ id: "e-1", kind: "poll", ref });

const validCreate = {
  question: "Lunch?",
  options: ["Pizza", "Sushi", "Tacos"],
  multiple: false,
  maxChoices: 1,
  anonymous: false,
  resultsVisibility: "ALWAYS",
  allowChange: true,
  closesAt: null,
};

async function createOne(
  t: Awaited<ReturnType<typeof startPlugin>>,
  patch: Record<string, unknown> = {},
) {
  const result = (await t
    .route("POST", "/polls")
    .handle(ctx("creator", { body: { ...validCreate, ...patch } }))) as {
    pollId: string;
    embedId: string;
  };
  const optionIds = t.memory.polls.get(result.pollId)?.options.map((o) => o.id) ?? [];
  return { ...result, optionIds };
}

async function expectRejected(result: unknown, status: number, code: string) {
  await assert.rejects(Promise.resolve(result), (error: { status?: number; code?: string }) => {
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}

describe("poll-plugin routes", () => {
  it("registers no command and five scoped routes", async () => {
    const { commands, routes } = await startPlugin();
    assert.equal(commands.length, 0);
    assert.deepEqual(routes.map((r) => `${r.method} ${r.path} ${r.scope}`).sort(), [
      "GET /state embed",
      "GET /voters embed",
      "POST /close embed",
      "POST /polls room",
      "POST /votes embed",
    ]);
    for (const route of routes) {
      assert.deepEqual(route.roomKinds, ["CHAT", "GROUP"]);
      assert.equal(route.auth, "session");
    }
  });

  it("creates a poll and its embed without sending a message", async () => {
    const t = await startPlugin();
    const { pollId, embedId } = await createOne(t);
    assert.equal(embedId, "e-1");
    assert.deepEqual(t.created, [{ roomId: "room-1", kind: "poll", ref: pollId }]);
    assert.equal(t.sends.length, 0);
    assert.equal(t.memory.polls.get(pollId)?.roomId, "room-1");
    assert.equal(t.memory.polls.get(pollId)?.creatorId, "creator");
  });

  it("rejects invalid input with 422 INVALID_POLL and stores nothing", async () => {
    const t = await startPlugin();
    await expectRejected(
      t
        .route("POST", "/polls")
        .handle(ctx("creator", { body: { ...validCreate, options: ["a", "A"] } })),
      422,
      "INVALID_POLL",
    );
    await expectRejected(
      t.route("POST", "/polls").handle(ctx("creator", { body: { nonsense: true } })),
      422,
      "INVALID_POLL",
    );
    assert.equal(t.memory.polls.size, 0);
  });

  it("deletes the poll when the embed create is rejected", async () => {
    const t = await startPlugin({ failEmbedCreate: true });
    await assert.rejects(
      Promise.resolve(t.route("POST", "/polls").handle(ctx("creator", { body: validCreate }))),
      /host rejected/,
    );
    assert.equal(t.memory.polls.size, 0);
  });

  it("answers state per viewer and hides after-vote counts until they vote", async () => {
    const t = await startPlugin();
    const { pollId, optionIds } = await createOne(t, { resultsVisibility: "AFTER_VOTE" });
    const embed = embedFor(pollId);
    const before = (await t.route("GET", "/state").handle(ctx("ann", { embed }))) as {
      counts: unknown;
      canClose: boolean;
    };
    assert.equal(before.counts, null);
    assert.equal(before.canClose, false);
    await t
      .route("POST", "/votes")
      .handle(ctx("ann", { embed, body: { optionIds: [optionIds[0]] } }));
    const after = (await t.route("GET", "/state").handle(ctx("ann", { embed }))) as {
      counts: Record<string, number>;
      selected: string[];
    };
    assert.deepEqual(after.selected, [optionIds[0]]);
    assert.equal(after.counts[optionIds[0] ?? ""], 1);
    assert.equal(t.published.at(-1)?.data.counts, null);
  });

  it("maps vote errors to their status and plugin code", async () => {
    const t = await startPlugin({ now: () => new Date("2026-11-24T10:00:00.000Z") });
    const { pollId, optionIds } = await createOne(t, { allowChange: false });
    const embed = embedFor(pollId);
    const vote = (optionIdsBody: string[]) =>
      t.route("POST", "/votes").handle(ctx("ann", { embed, body: { optionIds: optionIdsBody } }));
    await expectRejected(vote([optionIds[0] ?? "", optionIds[1] ?? ""]), 422, "TOO_MANY_CHOICES");
    await expectRejected(vote(["nope"]), 422, "OPTION_INVALID");
    await vote([optionIds[0] ?? ""]);
    await expectRejected(vote([optionIds[1] ?? ""]), 409, "VOTE_LOCKED");
    const publishes = t.published.length;
    await vote([optionIds[0] ?? ""]);
    assert.equal(t.published.length, publishes);
  });

  it("lets only the creator close, once", async () => {
    const t = await startPlugin();
    const { pollId } = await createOne(t);
    const embed = embedFor(pollId);
    await expectRejected(
      t.route("POST", "/close").handle(ctx("ann", { embed })),
      403,
      "NOT_CREATOR",
    );
    await t.route("POST", "/close").handle(ctx("creator", { embed }));
    assert.ok(t.published.at(-1)?.data.closedAt);
    await expectRejected(
      t.route("POST", "/close").handle(ctx("creator", { embed })),
      409,
      "POLL_CLOSED",
    );
    await expectRejected(
      t.route("POST", "/votes").handle(ctx("ann", { embed, body: { optionIds: [] } })),
      409,
      "POLL_CLOSED",
    );
  });

  it("guards the voter list", async () => {
    const t = await startPlugin();
    const open = await createOne(t);
    await t
      .route("POST", "/votes")
      .handle(
        ctx("ann", { embed: embedFor(open.pollId), body: { optionIds: [open.optionIds[0]] } }),
      );
    const page = await t
      .route("GET", "/voters")
      .handle(ctx("bob", { embed: embedFor(open.pollId), query: { optionId: open.optionIds[0] } }));
    assert.deepEqual(page, { userIds: ["ann"], nextCursor: null });
    await expectRejected(
      Promise.resolve(
        t
          .route("GET", "/voters")
          .handle(ctx("bob", { embed: embedFor(open.pollId), query: { optionId: "foreign" } })),
      ),
      422,
      "OPTION_INVALID",
    );

    const anon = await createOne(t, { anonymous: true });
    await expectRejected(
      Promise.resolve(
        t.route("GET", "/voters").handle(
          ctx("creator", {
            embed: embedFor(anon.pollId),
            query: { optionId: anon.optionIds[0] },
          }),
        ),
      ),
      403,
      "VOTERS_HIDDEN",
    );

    const hidden = await createOne(t, { resultsVisibility: "AFTER_CLOSE" });
    await expectRejected(
      Promise.resolve(
        t.route("GET", "/voters").handle(
          ctx("bob", {
            embed: embedFor(hidden.pollId),
            query: { optionId: hidden.optionIds[0] },
          }),
        ),
      ),
      403,
      "RESULTS_HIDDEN",
    );
  });
});

describe("poll-plugin ordering", () => {
  it("publishes overlapping votes in revision order with the final counts last", async () => {
    const t = await startPlugin({ slowFirstPublish: true });
    const { pollId, optionIds } = await createOne(t);
    const embed = embedFor(pollId);
    await Promise.all([
      t.route("POST", "/votes").handle(ctx("ann", { embed, body: { optionIds: [optionIds[0]] } })),
      t.route("POST", "/votes").handle(ctx("bob", { embed, body: { optionIds: [optionIds[0]] } })),
    ]);
    const revisions = t.published.map((p) => p.data.revision);
    assert.deepEqual(
      revisions,
      [...revisions].sort((a, b) => a - b),
    );
    assert.equal(revisions.length, 2);
    assert.deepEqual(t.published.at(-1)?.data.counts, {
      [optionIds[0] ?? ""]: 2,
      [optionIds[1] ?? ""]: 0,
      [optionIds[2] ?? ""]: 0,
    });
  });
});

describe("poll-plugin auto close", () => {
  const closesAt = "2026-11-24T10:30:00.000Z";

  async function dueStart(options: { failPublish?: boolean } = {}) {
    let clock = new Date("2026-11-24T10:00:00.000Z");
    const t = await startPlugin({ now: () => clock, ...options });
    const created = await createOne(t, { closesAt });
    clock = new Date("2026-11-24T10:31:00.000Z");
    return { t, ...created };
  }

  it("closes once for concurrent state requests and publishes one closed data", async () => {
    const { t, pollId } = await dueStart();
    const embed = embedFor(pollId);
    const [a, b] = (await Promise.all([
      t.route("GET", "/state").handle(ctx("ann", { embed })),
      t.route("GET", "/state").handle(ctx("bob", { embed })),
    ])) as { closedAt: string | null; revision: number }[];
    assert.equal(a?.closedAt, closesAt);
    assert.equal(b?.closedAt, closesAt);
    assert.equal(t.memory.polls.get(pollId)?.revision, 1);
    assert.equal(t.published.length, 1);
    assert.equal(t.published[0]?.data.closedAt, closesAt);
  });

  it("still answers when the publish is rejected", async () => {
    const { t, pollId } = await dueStart({ failPublish: true });
    const state = (await t
      .route("GET", "/state")
      .handle(ctx("ann", { embed: embedFor(pollId) }))) as { closedAt: string | null };
    assert.equal(state.closedAt, closesAt);
  });
});
