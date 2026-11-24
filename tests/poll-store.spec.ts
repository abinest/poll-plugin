import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { CreatePollInput } from "../src/contract.ts";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import {
  autoClose,
  closePoll,
  createPoll,
  deletePoll,
  listVoters,
  replaceVotes,
} from "../src/poll-store.ts";

type Call = { op: string; args: unknown };

function fakePrisma(handlers: Record<string, (args: never) => unknown>) {
  const calls: Call[] = [];
  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, method: string) => async (args: never) => {
          calls.push({ op: `${name}.${method}`, args });
          return handlers[`${name}.${method}`]?.(args);
        },
      },
    );
  const tx = { poll: model("poll"), pollOption: model("pollOption"), pollVote: model("pollVote") };
  const prisma = {
    ...tx,
    $transaction: async (fn: (t: typeof tx) => unknown) => {
      calls.push({ op: "$transaction", args: undefined });
      return fn(tx);
    },
  } as unknown as PrismaClient;
  return { prisma, calls };
}

const input: CreatePollInput = {
  question: "Lunch?",
  options: ["Pizza", "Sushi"],
  multiple: false,
  maxChoices: 1,
  anonymous: true,
  resultsVisibility: "AFTER_VOTE",
  allowChange: false,
  closesAt: "2026-12-01T10:00:00.000Z",
};

describe("createPoll", () => {
  it("creates the poll and ordered options in one transaction", async () => {
    const { prisma, calls } = fakePrisma({ "poll.create": () => ({ id: "p1" }) });
    assert.equal(await createPoll(prisma, { roomId: "r1", creatorId: "u1", input }), "p1");
    assert.deepEqual(
      calls.map((c) => c.op),
      ["$transaction", "poll.create"],
    );
    assert.deepEqual(calls[1]?.args, {
      data: {
        roomId: "r1",
        creatorId: "u1",
        question: "Lunch?",
        multiple: false,
        maxChoices: 1,
        anonymous: true,
        resultsVisibility: "AFTER_VOTE",
        allowChange: false,
        closesAt: new Date("2026-12-01T10:00:00.000Z"),
        options: {
          create: [
            { label: "Pizza", position: 0 },
            { label: "Sushi", position: 1 },
          ],
        },
      },
      select: { id: true },
    });
  });

  it("deletes a poll by id", async () => {
    const { prisma, calls } = fakePrisma({});
    await deletePoll(prisma, "p1");
    assert.deepEqual(calls, [{ op: "poll.deleteMany", args: { where: { id: "p1" } } }]);
  });
});

describe("replaceVotes", () => {
  const stored = {
    id: "p1",
    roomId: "r1",
    creatorId: "u1",
    question: "Q",
    multiple: false,
    maxChoices: 1,
    anonymous: false,
    resultsVisibility: "ALWAYS",
    allowChange: true,
    revision: 4,
    closesAt: null,
    closedAt: null,
    options: [
      { id: "o1", label: "A", position: 0 },
      { id: "o2", label: "B", position: 1 },
    ],
  };

  function setup() {
    return fakePrisma({
      "poll.findUnique": () => stored,
      "pollVote.findMany": () => [{ optionId: "o1" }],
      "poll.update": () => ({ revision: 5 }),
      "pollVote.groupBy": (args: { by: string[] }) =>
        args.by[0] === "optionId"
          ? [{ optionId: "o2", _count: { _all: 2 } }]
          : [{ userId: "u1" }, { userId: "u2" }],
    });
  }

  it("deletes, recreates, bumps revision and recounts in one transaction", async () => {
    const { prisma, calls } = setup();
    const result = await replaceVotes(prisma, {
      pollId: "p1",
      userId: "u1",
      decide: (_poll, current) => {
        assert.deepEqual(current, ["o1"]);
        return { kind: "replace", optionIds: ["o2"] };
      },
    });
    assert.deepEqual(result, {
      kind: "changed",
      snapshot: { revision: 5, voterCount: 2, counts: new Map([["o2", 2]]) },
    });
    const writes = calls.filter((c) => /deleteMany|createMany|update$/.test(c.op));
    assert.deepEqual(writes, [
      { op: "pollVote.deleteMany", args: { where: { pollId: "p1", userId: "u1" } } },
      {
        op: "pollVote.createMany",
        args: { data: [{ pollId: "p1", optionId: "o2", userId: "u1" }] },
      },
      {
        op: "poll.update",
        args: {
          where: { id: "p1" },
          data: { revision: { increment: 1 } },
          select: { revision: true },
        },
      },
    ]);
    assert.equal(calls.filter((c) => c.op === "$transaction").length, 1);
  });

  it("skips createMany when retracting", async () => {
    const { prisma, calls } = setup();
    await replaceVotes(prisma, {
      pollId: "p1",
      userId: "u1",
      decide: () => ({ kind: "replace", optionIds: [] }),
    });
    assert.ok(!calls.some((c) => c.op === "pollVote.createMany"));
    assert.ok(calls.some((c) => c.op === "pollVote.deleteMany"));
  });

  it("writes nothing for a noop or an error decision", async () => {
    for (const decision of [{ kind: "noop" }, { kind: "error", code: "VOTE_LOCKED" }] as const) {
      const { prisma, calls } = setup();
      const result = await replaceVotes(prisma, {
        pollId: "p1",
        userId: "u1",
        decide: () => decision,
      });
      assert.deepEqual(result, decision);
      assert.ok(!calls.some((c) => /deleteMany|createMany|update$/.test(c.op)));
    }
  });

  it("returns null for a missing poll", async () => {
    const { prisma } = fakePrisma({ "poll.findUnique": () => null });
    assert.equal(
      await replaceVotes(prisma, { pollId: "x", userId: "u1", decide: () => ({ kind: "noop" }) }),
      null,
    );
  });
});

describe("autoClose and closePoll", () => {
  const now = new Date("2026-11-24T10:00:00.000Z");
  const closesAt = new Date("2026-11-24T09:00:00.000Z");

  it("updates only an open poll whose close time passed and bumps revision", async () => {
    const { prisma, calls } = fakePrisma({ "poll.updateMany": () => ({ count: 1 }) });
    assert.equal(await autoClose(prisma, { id: "p1", closesAt, closedAt: null }, now), true);
    assert.deepEqual(calls[0]?.args, {
      where: { id: "p1", closedAt: null, closesAt },
      data: { closedAt: closesAt, revision: { increment: 1 } },
    });
  });

  it("returns false when another request won, and skips the query when not due", async () => {
    const lost = fakePrisma({ "poll.updateMany": () => ({ count: 0 }) });
    assert.equal(await autoClose(lost.prisma, { id: "p1", closesAt, closedAt: null }, now), false);
    const open = fakePrisma({});
    const later = new Date("2026-11-24T11:00:00.000Z");
    assert.equal(
      await autoClose(open.prisma, { id: "p1", closesAt: later, closedAt: null }, now),
      false,
    );
    assert.equal(
      await autoClose(open.prisma, { id: "p1", closesAt: null, closedAt: null }, now),
      false,
    );
    assert.equal(open.calls.length, 0);
  });

  it("closes once with a revision bump", async () => {
    const { prisma, calls } = fakePrisma({ "poll.updateMany": () => ({ count: 1 }) });
    assert.equal(await closePoll(prisma, "p1", now), true);
    assert.deepEqual(calls[0]?.args, {
      where: { id: "p1", closedAt: null },
      data: { closedAt: now, revision: { increment: 1 } },
    });
  });
});

describe("listVoters", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `v${i}`, userId: `u${i}` }));

  it("asks for 51 oldest-first rows and returns a cursor when more exist", async () => {
    const { prisma, calls } = fakePrisma({ "pollVote.findMany": () => rows(51) });
    const page = await listVoters(prisma, { pollId: "p1", optionId: "o1", cursor: undefined });
    assert.equal(page.userIds.length, 50);
    assert.equal(page.nextCursor, "v49");
    assert.deepEqual(calls[0]?.args, {
      where: { pollId: "p1", optionId: "o1" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 51,
      select: { id: true, userId: true },
    });
  });

  it("continues after the cursor and ends with a null cursor", async () => {
    const { prisma, calls } = fakePrisma({ "pollVote.findMany": () => rows(10) });
    const page = await listVoters(prisma, { pollId: "p1", optionId: "o1", cursor: "v49" });
    assert.equal(page.userIds.length, 10);
    assert.equal(page.nextCursor, null);
    assert.deepEqual((calls[0]?.args as { cursor: unknown; skip: unknown }).cursor, { id: "v49" });
    assert.equal((calls[0]?.args as { skip: number }).skip, 1);
  });
});
