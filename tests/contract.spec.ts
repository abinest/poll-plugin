import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createPollIssues, type CreatePollInput } from "../src/contract.ts";

const now = new Date("2026-11-24T10:00:00.000Z");

function input(patch: Partial<CreatePollInput> = {}): CreatePollInput {
  return {
    question: "Lunch?",
    options: ["Pizza", "Sushi"],
    multiple: false,
    maxChoices: 1,
    anonymous: false,
    resultsVisibility: "ALWAYS",
    allowChange: true,
    closesAt: null,
    ...patch,
  };
}

describe("createPollIssues", () => {
  it("accepts a valid poll", () => {
    assert.deepEqual(createPollIssues(input(), now), []);
  });

  it("rejects an empty or too long question after trimming", () => {
    assert.deepEqual(createPollIssues(input({ question: "   " }), now), ["question"]);
    assert.deepEqual(createPollIssues(input({ question: "a".repeat(301) }), now), ["question"]);
    assert.deepEqual(createPollIssues(input({ question: ` ${"a".repeat(300)} ` }), now), []);
  });

  it("requires 2 to 10 options", () => {
    assert.deepEqual(createPollIssues(input({ options: ["Pizza"] }), now), ["optionCount"]);
    const eleven = Array.from({ length: 11 }, (_, i) => `o${i}`);
    assert.ok(createPollIssues(input({ options: eleven }), now).includes("optionCount"));
    const ten = Array.from({ length: 10 }, (_, i) => `o${i}`);
    assert.deepEqual(createPollIssues(input({ options: ten }), now), []);
  });

  it("limits option length to 1..100 after trimming", () => {
    assert.deepEqual(createPollIssues(input({ options: ["Pizza", "  "] }), now), ["optionLength"]);
    assert.deepEqual(createPollIssues(input({ options: ["Pizza", "a".repeat(101)] }), now), [
      "optionLength",
    ]);
  });

  it("rejects case-insensitive duplicates after trimming", () => {
    assert.deepEqual(createPollIssues(input({ options: ["Pizza", " pizza "] }), now), [
      "optionDuplicate",
    ]);
  });

  it("limits maxChoices by mode", () => {
    assert.deepEqual(createPollIssues(input({ maxChoices: 2 }), now), ["maxChoices"]);
    const multiple = input({ multiple: true, options: ["a", "b", "c"], maxChoices: 3 });
    assert.deepEqual(createPollIssues(multiple, now), []);
    assert.deepEqual(createPollIssues({ ...multiple, maxChoices: 1 }, now), ["maxChoices"]);
    assert.deepEqual(createPollIssues({ ...multiple, maxChoices: 4 }, now), ["maxChoices"]);
  });

  it("requires closesAt to be later than now", () => {
    assert.deepEqual(createPollIssues(input({ closesAt: "2026-11-24T09:59:00.000Z" }), now), [
      "closesAt",
    ]);
    assert.deepEqual(createPollIssues(input({ closesAt: "2026-11-24T10:00:00.000Z" }), now), [
      "closesAt",
    ]);
    assert.deepEqual(createPollIssues(input({ closesAt: "2026-11-24T10:01:00.000Z" }), now), []);
  });
});
