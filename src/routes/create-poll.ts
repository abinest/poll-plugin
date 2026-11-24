import { type PluginRoute } from "@abinest/plugin-sdk-server";

import { createPollInputSchema, type CreatePollResponse } from "../contract.ts";
import { validateCreate } from "../poll-rules.ts";
import { createPoll, deletePoll } from "../poll-store.ts";

import { EMBED_KIND, ROOM_KINDS, type PollRouteContext } from "./context.ts";
import { reject, requireUserId } from "./errors.ts";

export function createPollRoute(ctx: PollRouteContext): PluginRoute {
  return {
    method: "POST",
    path: "/polls",
    auth: "session",
    scope: "room",
    roomKinds: ROOM_KINDS,
    handle: async (req): Promise<CreatePollResponse> => {
      const userId = requireUserId(req);
      if (!req.room) {
        throw new Error("room route missing room");
      }
      const parsed = createPollInputSchema.safeParse(req.body);
      if (!parsed.success) {
        throw reject("INVALID_POLL");
      }
      const validation = validateCreate(parsed.data, ctx.now());
      if (!validation.ok) {
        throw reject(validation.code);
      }
      const db = ctx.db();
      const pollId = await createPoll(db, {
        roomId: req.room.id,
        creatorId: userId,
        input: validation.value,
      });
      try {
        const embed = await ctx.app.embeds.create({
          roomId: req.room.id,
          kind: EMBED_KIND,
          ref: pollId,
        });
        return { pollId, embedId: embed.id };
      } catch (error) {
        await deletePoll(db, pollId);
        throw error;
      }
    },
  };
}
