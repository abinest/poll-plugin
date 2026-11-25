import { VOTERS_PAGE_SIZE, type CreatePollInput } from "./contract.ts";
import { type PollRuleView, type VoteDecision } from "./poll-rules.ts";

import type { Prisma, PrismaClient } from "./generated/prisma/client.js";

type Db = Pick<Prisma.TransactionClient, "poll" | "pollOption" | "pollVote">;

export interface StoredPoll extends PollRuleView {
  id: string;
  roomId: string;
  creatorId: string;
  question: string;
  anonymous: boolean;
  revision: number;
  options: { id: string; label: string; position: number }[];
}

export interface VoteSnapshot {
  revision: number;
  voterCount: number;
  counts: Map<string, number>;
}

export type ReplaceResult =
  | { kind: "noop" }
  | { kind: "error"; code: Extract<VoteDecision, { kind: "error" }>["code"] }
  | { kind: "changed"; snapshot: VoteSnapshot };

const pollInclude = { options: { orderBy: { position: "asc" } } } as const;

export async function createPoll(
  prisma: PrismaClient,
  args: { roomId: string; creatorId: string; input: CreatePollInput },
): Promise<string> {
  const { input } = args;
  const poll = await prisma.$transaction((tx) =>
    tx.poll.create({
      data: {
        roomId: args.roomId,
        creatorId: args.creatorId,
        question: input.question,
        multiple: input.multiple,
        maxChoices: input.maxChoices,
        anonymous: input.anonymous,
        resultsVisibility: input.resultsVisibility,
        allowChange: input.allowChange,
        closesAt: input.closesAt === null ? null : new Date(input.closesAt),
        options: {
          create: input.options.map((label, position) => ({ label, position })),
        },
      },
      select: { id: true },
    }),
  );
  return poll.id;
}

export async function deletePoll(prisma: PrismaClient, pollId: string): Promise<void> {
  await prisma.poll.deleteMany({ where: { id: pollId } });
}

export async function getPoll(db: Db, pollId: string): Promise<StoredPoll | null> {
  return db.poll.findUnique({ where: { id: pollId }, include: pollInclude });
}

export async function getViewerVotes(db: Db, pollId: string, userId: string): Promise<string[]> {
  const rows = await db.pollVote.findMany({
    where: { pollId, userId },
    select: { optionId: true },
  });
  return rows.map((row) => row.optionId);
}

export async function getSnapshot(db: Db, pollId: string, revision: number): Promise<VoteSnapshot> {
  const [grouped, voters] = await Promise.all([
    db.pollVote.groupBy({ by: ["optionId"], where: { pollId }, _count: { _all: true } }),
    db.pollVote.groupBy({ by: ["userId"], where: { pollId } }),
  ]);
  return {
    revision,
    voterCount: voters.length,
    counts: new Map(grouped.map((row) => [row.optionId, row._count._all])),
  };
}

/**
 * Replaces the caller's votes in one interactive transaction. `decide` runs against the rows read
 * inside the transaction, so the decision and the write see the same state.
 */
export async function replaceVotes(
  prisma: PrismaClient,
  args: {
    pollId: string;
    userId: string;
    decide: (poll: StoredPoll, current: string[]) => VoteDecision;
  },
): Promise<ReplaceResult | null> {
  return prisma.$transaction(async (tx): Promise<ReplaceResult | null> => {
    const poll = await getPoll(tx, args.pollId);
    if (!poll) {
      return null;
    }
    const current = await getViewerVotes(tx, args.pollId, args.userId);
    const decision = args.decide(poll, current);
    if (decision.kind === "noop") {
      return { kind: "noop" };
    }
    if (decision.kind === "error") {
      return { kind: "error", code: decision.code };
    }
    await tx.pollVote.deleteMany({ where: { pollId: args.pollId, userId: args.userId } });
    if (decision.optionIds.length > 0) {
      await tx.pollVote.createMany({
        data: decision.optionIds.map((optionId) => ({
          pollId: args.pollId,
          optionId,
          userId: args.userId,
        })),
      });
    }
    const updated = await tx.poll.update({
      where: { id: args.pollId },
      data: { revision: { increment: 1 } },
      select: { revision: true },
    });
    return { kind: "changed", snapshot: await getSnapshot(tx, args.pollId, updated.revision) };
  });
}

/**
 * Closes a poll whose `closesAt` has passed. `updateMany` cannot copy a column, so the stored
 * `closesAt` is matched in the filter and written to `closedAt`; only the caller whose update
 * count is 1 may publish.
 */
export async function autoClose(
  db: Db,
  poll: Pick<StoredPoll, "id" | "closesAt" | "closedAt">,
  now: Date,
): Promise<boolean> {
  if (poll.closedAt !== null || poll.closesAt === null || poll.closesAt.getTime() > now.getTime()) {
    return false;
  }
  const result = await db.poll.updateMany({
    where: { id: poll.id, closedAt: null, closesAt: poll.closesAt },
    data: { closedAt: poll.closesAt, revision: { increment: 1 } },
  });
  return result.count === 1;
}

export async function closePoll(db: Db, pollId: string, now: Date): Promise<boolean> {
  const result = await db.poll.updateMany({
    where: { id: pollId, closedAt: null },
    data: { closedAt: now, revision: { increment: 1 } },
  });
  return result.count === 1;
}

export async function listVoters(
  db: Db,
  args: { pollId: string; optionId: string; cursor: string | undefined },
): Promise<{ userIds: string[]; nextCursor: string | null }> {
  const rows = await db.pollVote.findMany({
    where: { pollId: args.pollId, optionId: args.optionId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: VOTERS_PAGE_SIZE + 1,
    ...(args.cursor === undefined ? {} : { cursor: { id: args.cursor }, skip: 1 }),
    select: { id: true, userId: true },
  });
  const page = rows.slice(0, VOTERS_PAGE_SIZE);
  const last = page.at(-1);
  return {
    userIds: page.map((row) => row.userId),
    nextCursor: rows.length > VOTERS_PAGE_SIZE && last ? last.id : null,
  };
}
