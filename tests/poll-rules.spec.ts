import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type CreatePollInput } from "../src/contract.ts";
import {
  buildLiveData,
  decideVote,
  isClosed,
  resultsPublic,
  validateCreate,
  viewerSeesResults,
  type PollRuleView,
} from "../src/poll-rules.ts";

const now = new Date("2026-11-24T10:00:00.000Z");
const past = new Date("2026-11-24T09:00:00.000Z");
const future = new Date("2026-11-24T11:00:00.000Z");

function poll(patch: Partial<PollRuleView> = {}): PollRuleView {
  return {
    multiple: false,
    maxChoices: 1,
    allowChange: true,
    resultsVisibility: "ALWAYS",
    closesAt: null,
    closedAt: null,
    ...patch,
  };
}

const options = new Set(["o1", "o2", "o3"]);

function vote(current: string[], requested: string[], patch: Partial<PollRuleView> = {}) {
  return decideVote({
    poll: poll(patch),
    validOptionIds: options,
    current,
    requested,
    now,
  });
}

describe("validateCreate", () => {
  const base: CreatePollInput = {
    question: " Lunch? ",
    options: [" Pizza ", "Sushi"],
    multiple: false,
    maxChoices: 1,
    anonymous: false,
    resultsVisibility: "ALWAYS",
    allowChange: true,
    closesAt: null,
  };

  it("returns the trimmed input", () => {
    const result = validateCreate(base, now);
    assert.ok(result.ok);
    assert.equal(result.value.question, "Lunch?");
    assert.deepEqual(result.value.options, ["Pizza", "Sushi"]);
  });

  it("rejects a past closesAt with INVALID_POLL", () => {
    assert.deepEqual(validateCreate({ ...base, closesAt: past.toISOString() }, now), {
      ok: false,
      code: "INVALID_POLL",
    });
  });
});

describe("isClosed", () => {
  it("is closed by closedAt or a passed closesAt", () => {
    assert.equal(isClosed(poll(), now), false);
    assert.equal(isClosed(poll({ closedAt: past }), now), true);
    assert.equal(isClosed(poll({ closesAt: past }), now), true);
    assert.equal(isClosed(poll({ closesAt: future }), now), false);
  });
});

describe("results visibility", () => {
  it("ALWAYS is public and visible to everyone", () => {
    const p = poll();
    assert.equal(resultsPublic(p, now), true);
    assert.equal(viewerSeesResults(p, false, now), true);
  });

  it("AFTER_VOTE is never public, visible to voters", () => {
    const p = poll({ resultsVisibility: "AFTER_VOTE" });
    assert.equal(resultsPublic(p, now), false);
    assert.equal(viewerSeesResults(p, false, now), false);
    assert.equal(viewerSeesResults(p, true, now), true);
    const closed = poll({ resultsVisibility: "AFTER_VOTE", closedAt: past });
    assert.equal(resultsPublic(closed, now), false);
    assert.equal(viewerSeesResults(closed, false, now), false);
  });

  it("AFTER_CLOSE becomes public on close", () => {
    const open = poll({ resultsVisibility: "AFTER_CLOSE" });
    assert.equal(resultsPublic(open, now), false);
    assert.equal(viewerSeesResults(open, true, now), false);
    const closed = poll({ resultsVisibility: "AFTER_CLOSE", closesAt: past });
    assert.equal(resultsPublic(closed, now), true);
    assert.equal(viewerSeesResults(closed, false, now), true);
  });
});

describe("decideVote", () => {
  it("replaces with a first vote", () => {
    assert.deepEqual(vote([], ["o1"]), { kind: "replace", optionIds: ["o1"] });
  });

  it("rejects votes on closed polls", () => {
    assert.deepEqual(vote([], ["o1"], { closesAt: past }), { kind: "error", code: "POLL_CLOSED" });
    assert.deepEqual(vote([], ["o1"], { closedAt: past }), { kind: "error", code: "POLL_CLOSED" });
  });

  it("rejects unknown and repeated option ids", () => {
    assert.deepEqual(vote([], ["x"]), { kind: "error", code: "OPTION_INVALID" });
    assert.deepEqual(vote([], ["o1", "o1"], { maxChoices: 2 }), {
      kind: "error",
      code: "OPTION_INVALID",
    });
  });

  it("enforces the single and multiple limits", () => {
    assert.deepEqual(vote([], ["o1", "o2"]), { kind: "error", code: "TOO_MANY_CHOICES" });
    const multi = { multiple: true, maxChoices: 2 };
    assert.deepEqual(vote([], ["o1", "o2"], multi), {
      kind: "replace",
      optionIds: ["o1", "o2"],
    });
    assert.deepEqual(vote([], ["o1", "o2", "o3"], multi), {
      kind: "error",
      code: "TOO_MANY_CHOICES",
    });
  });

  it("locks changes and retracts when changes are not allowed", () => {
    const locked = { allowChange: false };
    assert.deepEqual(vote(["o1"], ["o2"], locked), { kind: "error", code: "VOTE_LOCKED" });
    assert.deepEqual(vote(["o1"], [], locked), { kind: "error", code: "VOTE_LOCKED" });
    assert.deepEqual(vote([], ["o1"], locked), { kind: "replace", optionIds: ["o1"] });
  });

  it("retracts when changes are allowed", () => {
    assert.deepEqual(vote(["o1"], []), { kind: "replace", optionIds: [] });
  });

  it("is a noop for the same selection, in any order", () => {
    assert.deepEqual(vote(["o1"], ["o1"]), { kind: "noop" });
    assert.deepEqual(vote([], []), { kind: "noop" });
    assert.deepEqual(vote(["o1", "o2"], ["o2", "o1"], { maxChoices: 2 }), { kind: "noop" });
    assert.deepEqual(vote(["o1"], ["o1"], { allowChange: false }), { kind: "noop" });
  });
});

describe("buildLiveData", () => {
  const counts = new Map([
    ["o1", 2],
    ["o2", 1],
  ]);
  const optionIds = ["o1", "o2", "o3"];

  it("publishes counts for every option when public", () => {
    assert.deepEqual(
      buildLiveData({ poll: { ...poll(), revision: 3 }, voterCount: 3, counts, optionIds, now }),
      {
        v: 1,
        revision: 3,
        closesAt: null,
        closedAt: null,
        voterCount: 3,
        counts: { o1: 2, o2: 1, o3: 0 },
      },
    );
  });

  it("hides counts and carries no user ids when not public", () => {
    const data = buildLiveData({
      poll: { ...poll({ resultsVisibility: "AFTER_VOTE", closesAt: future }), revision: 1 },
      voterCount: 3,
      counts,
      optionIds,
      now,
    });
    assert.equal(data.counts, null);
    assert.deepEqual(Object.keys(data).sort(), [
      "closedAt",
      "closesAt",
      "counts",
      "revision",
      "v",
      "voterCount",
    ]);
    assert.equal(data.closesAt, future.toISOString());
  });
});
