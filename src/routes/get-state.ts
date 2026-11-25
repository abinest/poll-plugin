import { type PluginRoute } from "@abinest/plugin-sdk-server";

import { type PollState } from "../contract.ts";

import { ROOM_KINDS, type PollRouteContext } from "./context.ts";
import { requireEmbedRef, requireUserId } from "./errors.ts";

export function getStateRoute(ctx: PollRouteContext): PluginRoute {
  return {
    method: "GET",
    path: "/state",
    auth: "session",
    scope: "embed",
    roomKinds: ROOM_KINDS,
    handle: async (req): Promise<PollState> => {
      const userId = requireUserId(req);
      const pollId = requireEmbedRef(req);
      const poll = await ctx.queued(pollId, () => ctx.loadFresh(pollId));
      return ctx.stateFor(poll, userId);
    },
  };
}
