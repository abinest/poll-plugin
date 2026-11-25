import { type PluginRoute } from "@abinest/plugin-sdk-server";

import { voteInputSchema, type PollState } from "../contract.ts";
import { decideVote } from "../poll-rules.ts";
import { getPoll, replaceVotes } from "../poll-store.ts";

import { ROOM_KINDS, type PollRouteContext } from "./context.ts";
import { badRequest, pollNotFound, reject, requireEmbedRef, requireUserId } from "./errors.ts";

export function postVoteRoute(ctx: PollRouteContext): PluginRoute {
  return {
    method: "POST",
    path: "/votes",
    auth: "session",
    scope: "embed",
    roomKinds: ROOM_KINDS,
    handle: async (req): Promise<PollState> => {
      const userId = requireUserId(req);
      const pollId = requireEmbedRef(req);
      const parsed = voteInputSchema.safeParse(req.body);

      if (!parsed.success) {
        throw badRequest();
      }

      return ctx.queued(pollId, async () => {
        await ctx.loadFresh(pollId);
        const result = await replaceVotes(ctx.db(), {
          pollId,
          userId,
          decide: (poll, current) =>
            decideVote({
              poll,
              validOptionIds: new Set(poll.options.map((option) => option.id)),
              current,
              requested: parsed.data.optionIds,
              now: ctx.now(),
            }),
        });
        if (!result) {
          throw pollNotFound();
        }
        if (result.kind === "error") {
          throw reject(result.code);
        }
        if (result.kind === "changed") {
          await ctx.publish(pollId);
        }
        const poll = await getPoll(ctx.db(), pollId);
        if (!poll) {
          throw pollNotFound();
        }
        return ctx.stateFor(poll, userId);
      });
    },
  };
}
