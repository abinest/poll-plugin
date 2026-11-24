// zod/mini keeps the panel bundle small: this module is bundled into dist/ui.js.
import * as z from "zod/mini";

export const QUESTION_MAX = 300;
export const OPTION_MAX = 100;
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 10;
export const VOTERS_PAGE_SIZE = 50;

export const resultsVisibilitySchema = z.enum(["ALWAYS", "AFTER_VOTE", "AFTER_CLOSE"]);
export type ResultsVisibility = z.output<typeof resultsVisibilitySchema>;

export const POLL_ERROR_CODES = [
  "INVALID_POLL",
  "OPTION_INVALID",
  "TOO_MANY_CHOICES",
  "VOTE_LOCKED",
  "POLL_CLOSED",
  "NOT_CREATOR",
  "VOTERS_HIDDEN",
  "RESULTS_HIDDEN",
] as const;
export type PollErrorCode = (typeof POLL_ERROR_CODES)[number];

/** Wire shape only; the field rules are in `createPollIssues`, shared by the form and the server. */
export const createPollInputSchema = z.object({
  question: z.string(),
  options: z.array(z.string()),
  multiple: z.boolean(),
  maxChoices: z.number().check(z.int()),
  anonymous: z.boolean(),
  resultsVisibility: resultsVisibilitySchema,
  allowChange: z.boolean(),
  closesAt: z.nullable(z.iso.datetime()),
});
export type CreatePollInput = z.output<typeof createPollInputSchema>;

export const createPollResponseSchema = z.object({ pollId: z.string(), embedId: z.string() });
export type CreatePollResponse = z.output<typeof createPollResponseSchema>;

export const voteInputSchema = z.object({ optionIds: z.array(z.string()) });
export type VoteInput = z.output<typeof voteInputSchema>;

export const closeInputSchema = z.object({});
export type CloseInput = z.output<typeof closeInputSchema>;

export const countsSchema = z.nullable(z.record(z.string(), z.number()));

export const pollStateSchema = z.object({
  question: z.string(),
  options: z.array(z.object({ id: z.string(), label: z.string() })),
  multiple: z.boolean(),
  maxChoices: z.number(),
  anonymous: z.boolean(),
  resultsVisibility: resultsVisibilitySchema,
  allowChange: z.boolean(),
  closesAt: z.nullable(z.string()),
  closedAt: z.nullable(z.string()),
  revision: z.number(),
  selected: z.array(z.string()),
  canClose: z.boolean(),
  canSeeResults: z.boolean(),
  voterCount: z.number(),
  counts: countsSchema,
});
export type PollState = z.output<typeof pollStateSchema>;

export const liveDataSchema = z.object({
  v: z.literal(1),
  revision: z.number(),
  closesAt: z.nullable(z.string()),
  closedAt: z.nullable(z.string()),
  voterCount: z.number(),
  counts: countsSchema,
});
export type LiveData = z.output<typeof liveDataSchema>;

export const votersQuerySchema = z.object({
  optionId: z.string(),
  cursor: z.optional(z.string()),
});

export const votersPageSchema = z.object({
  userIds: z.array(z.string()),
  nextCursor: z.nullable(z.string()),
});
export type VotersPage = z.output<typeof votersPageSchema>;

export type CreatePollIssue =
  "question" | "optionCount" | "optionLength" | "optionDuplicate" | "maxChoices" | "closesAt";

export function normalizeCreateInput(input: CreatePollInput): CreatePollInput {
  return {
    ...input,
    question: input.question.trim(),
    options: input.options.map((option) => option.trim()),
  };
}

/** Returns every rule the input breaks; an empty list means valid. `now` is the server time. */
export function createPollIssues(input: CreatePollInput, now: Date): CreatePollIssue[] {
  const { question, options } = normalizeCreateInput(input);
  const issues: CreatePollIssue[] = [];
  if (question.length < 1 || question.length > QUESTION_MAX) {
    issues.push("question");
  }
  if (options.length < OPTIONS_MIN || options.length > OPTIONS_MAX) {
    issues.push("optionCount");
  }
  if (options.some((option) => option.length < 1 || option.length > OPTION_MAX)) {
    issues.push("optionLength");
  }
  const lowered = options.map((option) => option.toLowerCase());
  if (new Set(lowered).size !== lowered.length) {
    issues.push("optionDuplicate");
  }
  const maxAllowed = input.multiple ? options.length : 1;
  const minAllowed = input.multiple ? 2 : 1;
  if (input.maxChoices < minAllowed || input.maxChoices > maxAllowed) {
    issues.push("maxChoices");
  }
  if (input.closesAt !== null && new Date(input.closesAt).getTime() <= now.getTime()) {
    issues.push("closesAt");
  }
  return issues;
}
