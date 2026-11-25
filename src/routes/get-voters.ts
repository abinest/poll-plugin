import { type PluginRoute } from "@abinest/plugin-sdk-server";

import { votersQuerySchema, type VotersPage } from "../contract.ts";
import { viewerSeesResults } from "../poll-rules.ts";
import { getViewerVotes, listVoters } from "../poll-store.ts";

import { ROOM_KINDS, type PollRouteContext } from "./context.ts";
import { badRequest, reject, requireEmbedRef, requireUserId } from "./errors.ts";

export function getVotersRoute(ctx: PollRouteContext): PluginRoute {
  return {
    method: "GET",
    path: "/voters",
    auth: "session",
    scope: "embed",
    roomKinds: ROOM_KINDS,
    handle: async (req): Promise<VotersPage> => {
      const userId = requireUserId(req);
      const pollId = requireEmbedRef(req);
      const parsed = votersQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw badRequest();
      }
      const poll = await ctx.queued(pollId, () => ctx.loadFresh(pollId));
      if (poll.anonymous) {
        throw reject("VOTERS_HIDDEN");
      }
      const selected = await getViewerVotes(ctx.db(), pollId, userId);
      if (!viewerSeesResults(poll, selected.length > 0, ctx.now())) {
        throw reject("RESULTS_HIDDEN");
      }
      if (!poll.options.some((option) => option.id === parsed.data.optionId)) {
        throw reject("OPTION_INVALID");
      }
      return listVoters(ctx.db(), {
        pollId,
        optionId: parsed.data.optionId,
        cursor: parsed.data.cursor,
      });
    },
  };
}
