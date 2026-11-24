import {
  createPollIssues,
  normalizeCreateInput,
  type CreatePollInput,
  type LiveData,
  type PollErrorCode,
  type PollState,
  type ResultsVisibility,
} from "./contract.ts";

export interface PollRuleView {
  multiple: boolean;
  maxChoices: number;
  allowChange: boolean;
  resultsVisibility: ResultsVisibility;
  closesAt: Date | null;
  closedAt: Date | null;
}

export type CreateValidation =
  { ok: true; value: CreatePollInput } | { ok: false; code: "INVALID_POLL" };

export function validateCreate(input: CreatePollInput, now: Date): CreateValidation {
  if (createPollIssues(input, now).length > 0) {
    return { ok: false, code: "INVALID_POLL" };
  }
  return { ok: true, value: normalizeCreateInput(input) };
}

export function isClosed(poll: Pick<PollRuleView, "closesAt" | "closedAt">, now: Date): boolean {
  return (
    poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt.getTime() <= now.getTime())
  );
}

/** Counts that may go into data published to the whole room. `AFTER_VOTE` is never public. */
export function resultsPublic(
  poll: Pick<PollRuleView, "resultsVisibility" | "closesAt" | "closedAt">,
  now: Date,
): boolean {
  if (poll.resultsVisibility === "ALWAYS") {
    return true;
  }
  return poll.resultsVisibility === "AFTER_CLOSE" && isClosed(poll, now);
}

export function viewerSeesResults(
  poll: Pick<PollRuleView, "resultsVisibility" | "closesAt" | "closedAt">,
  hasVoted: boolean,
  now: Date,
): boolean {
  if (resultsPublic(poll, now)) {
    return true;
  }
  return poll.resultsVisibility === "AFTER_VOTE" && hasVoted;
}

export type VoteDecision =
  | { kind: "noop" }
  | { kind: "replace"; optionIds: string[] }
  | { kind: "error"; code: PollErrorCode };

export function decideVote(args: {
  poll: PollRuleView;
  validOptionIds: ReadonlySet<string>;
  current: readonly string[];
  requested: readonly string[];
  now: Date;
}): VoteDecision {
  const { poll, validOptionIds, current, requested, now } = args;
  if (isClosed(poll, now)) {
    return { kind: "error", code: "POLL_CLOSED" };
  }
  const unique = new Set(requested);
  if (unique.size !== requested.length || requested.some((id) => !validOptionIds.has(id))) {
    return { kind: "error", code: "OPTION_INVALID" };
  }
  if (requested.length > poll.maxChoices) {
    return { kind: "error", code: "TOO_MANY_CHOICES" };
  }
  const same = current.length === unique.size && current.every((id) => unique.has(id));
  if (same) {
    return { kind: "noop" };
  }
  if (current.length > 0 && !poll.allowChange) {
    return { kind: "error", code: "VOTE_LOCKED" };
  }
  return { kind: "replace", optionIds: [...requested] };
}

export function buildLiveData(args: {
  poll: PollRuleView & { revision: number };
  voterCount: number;
  counts: ReadonlyMap<string, number>;
  optionIds: readonly string[];
  now: Date;
}): LiveData {
  const { poll, voterCount, counts, optionIds, now } = args;
  return {
    v: 1,
    revision: poll.revision,
    closesAt: poll.closesAt?.toISOString() ?? null,
    closedAt: poll.closedAt?.toISOString() ?? null,
    voterCount,
    counts: resultsPublic(poll, now)
      ? Object.fromEntries(optionIds.map((id) => [id, counts.get(id) ?? 0]))
      : null,
  };
}

export function buildState(args: {
  poll: PollRuleView & {
    question: string;
    anonymous: boolean;
    revision: number;
    creatorId: string;
    options: readonly { id: string; label: string }[];
  };
  viewerId: string;
  selected: readonly string[];
  voterCount: number;
  counts: ReadonlyMap<string, number>;
  now: Date;
}): PollState {
  const { poll, viewerId, selected, voterCount, counts, now } = args;
  const canSeeResults = viewerSeesResults(poll, selected.length > 0, now);
  return {
    question: poll.question,
    options: poll.options.map((option) => ({ id: option.id, label: option.label })),
    multiple: poll.multiple,
    maxChoices: poll.maxChoices,
    anonymous: poll.anonymous,
    resultsVisibility: poll.resultsVisibility,
    allowChange: poll.allowChange,
    closesAt: poll.closesAt?.toISOString() ?? null,
    closedAt: poll.closedAt?.toISOString() ?? null,
    revision: poll.revision,
    selected: [...selected],
    canClose: poll.creatorId === viewerId,
    canSeeResults,
    voterCount,
    counts: canSeeResults
      ? Object.fromEntries(poll.options.map((o) => [o.id, counts.get(o.id) ?? 0]))
      : null,
  };
}
