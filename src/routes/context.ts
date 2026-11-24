import { type PluginAppCtx, type PluginRoute } from "@abinest/plugin-sdk-server";

import { type PollState } from "../contract.ts";
import { buildLiveData, buildState } from "../poll-rules.ts";
import { autoClose, getPoll, getSnapshot, getViewerVotes, type StoredPoll } from "../poll-store.ts";

import { pollNotFound } from "./errors.ts";

import type { PrismaClient } from "../generated/prisma/client.js";

export const EMBED_KIND = "poll";
export const ROOM_KINDS = ["CHAT", "GROUP"] as const satisfies PluginRoute["roomKinds"];

/** What every route handler needs; built once per plugin start. */
export interface PollRouteContext {
  readonly app: PluginAppCtx;
  readonly now: () => Date;
  readonly db: () => PrismaClient;
  readonly queued: <T>(pollId: string, task: () => Promise<T>) => Promise<T>;
  /** Publishes the poll's committed state; a rejected publish is logged and ignored. */
  publish(pollId: string): Promise<void>;
  /** Applies a due automatic close. Must run inside the poll's queue so publishes keep revision order. */
  loadFresh(pollId: string): Promise<StoredPoll>;
  stateFor(poll: StoredPoll, viewerId: string): Promise<PollState>;
}

export function createPollRouteContext(args: {
  app: PluginAppCtx;
  now: () => Date;
  db: () => PrismaClient;
  queued: PollRouteContext["queued"];
}): PollRouteContext {
  const { app, now, db, queued } = args;

  async function publish(pollId: string): Promise<void> {
    try {
      const client = db();
      const poll = await getPoll(client, pollId);
      if (!poll) {
        return;
      }
      const snapshot = await getSnapshot(client, pollId, poll.revision);
      const data = buildLiveData({
        poll,
        voterCount: snapshot.voterCount,
        counts: snapshot.counts,
        optionIds: poll.options.map((option) => option.id),
        now: now(),
      });
      await app.embeds.publish(EMBED_KIND, pollId, data);
    } catch (error) {
      app.log.error(`[POLL]: publish failed for ${pollId}: ${String(error)}`);
    }
  }

  async function loadFresh(pollId: string): Promise<StoredPoll> {
    const client = db();
    const poll = await getPoll(client, pollId);
    if (!poll) {
      throw pollNotFound();
    }
    if (await autoClose(client, poll, now())) {
      await publish(pollId);
      const reloaded = await getPoll(client, pollId);
      if (reloaded) {
        return reloaded;
      }
    }
    return poll;
  }

  async function stateFor(poll: StoredPoll, viewerId: string): Promise<PollState> {
    const client = db();
    const [selected, snapshot] = await Promise.all([
      getViewerVotes(client, poll.id, viewerId),
      getSnapshot(client, poll.id, poll.revision),
    ]);
    return buildState({
      poll,
      viewerId,
      selected,
      voterCount: snapshot.voterCount,
      counts: snapshot.counts,
      now: now(),
    });
  }

  return { app, now, db, queued, publish, loadFresh, stateFor };
}
