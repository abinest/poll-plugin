import { PluginHttpError, type PluginReqCtx } from "@abinest/plugin-sdk-server";

import { type PollErrorCode } from "../contract.ts";

const ERROR_STATUS = {
  INVALID_POLL: 422,
  OPTION_INVALID: 422,
  TOO_MANY_CHOICES: 422,
  VOTE_LOCKED: 409,
  POLL_CLOSED: 409,
  NOT_CREATOR: 403,
  VOTERS_HIDDEN: 403,
  RESULTS_HIDDEN: 403,
} as const satisfies Record<PollErrorCode, 403 | 409 | 422>;

export function reject(code: PollErrorCode): PluginHttpError {
  return new PluginHttpError(ERROR_STATUS[code], code);
}

export const pollNotFound = (): PluginHttpError => new PluginHttpError(404, "POLL_NOT_FOUND");
export const badRequest = (): PluginHttpError => new PluginHttpError(400, "BAD_REQUEST");

export function requireUserId(req: PluginReqCtx): string {
  const user = req.auth.user;
  if (!user) {
    throw new Error("session route missing user");
  }
  return user.userId;
}

export function requireEmbedRef(req: PluginReqCtx): string {
  if (!req.embed) {
    throw new Error("embed route missing embed");
  }
  return req.embed.ref;
}
