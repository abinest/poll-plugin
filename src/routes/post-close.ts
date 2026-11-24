import { type PluginRoute } from "@abinest/plugin-sdk-server";

import { closeInputSchema, type PollState } from "../contract.ts";
import { isClosed } from "../poll-rules.ts";
import { closePoll, getPoll } from "../poll-store.ts";

import { ROOM_KINDS, type PollRouteContext } from "./context.ts";
import { badRequest, pollNotFound, reject, requireEmbedRef, requireUserId } from "./errors.ts";

export function postCloseRoute(ctx: PollRouteContext): PluginRoute {
  return {
    method: "POST",
    path: "/close",
    auth: "session",
    scope: "embed",
    roomKinds: ROOM_KINDS,
    handle: async (req): Promise<PollState> => {
      const userId = requireUserId(req);
      const pollId = requireEmbedRef(req);
      if (!closeInputSchema.safeParse(req.body).success) {
        throw badRequest();
      }
      return ctx.queued(pollId, async () => {
        const poll = await ctx.loadFresh(pollId);
        if (poll.creatorId !== userId) {
          throw reject("NOT_CREATOR");
        }
        if (isClosed(poll, ctx.now())) {
          throw reject("POLL_CLOSED");
        }
        if (!(await closePoll(ctx.db(), pollId, ctx.now()))) {
          throw reject("POLL_CLOSED");
        }
        await ctx.publish(pollId);
        const closed = await getPoll(ctx.db(), pollId);
        if (!closed) {
          throw pollNotFound();
        }
        return ctx.stateFor(closed, userId);
      });
    },
  };
}
