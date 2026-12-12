import assert from "node:assert/strict";
import { test } from "node:test";
import { reflectionDue, canShowReflection } from "../src/domain/reflections";
import { defaults, asRecord } from "../src/domain/types";
test("reflection invocation respects opt-in, last-check cadence and less-often suppression", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  assert.equal(reflectionDue(defaults, now), false);
  const prefs = { ...defaults, approvedContext: true, reflections: true };
  assert.equal(reflectionDue(prefs, now), true);
  assert.equal(
    reflectionDue({ ...prefs, lastCheckedAt: "2026-12-11T12:00:00.000Z" }, now),
    false,
  );
  assert.equal(
    reflectionDue(
      { ...prefs, lessOftenUntil: "2027-01-01T00:00:00.000Z" },
      now,
    ),
    false,
  );
});
test("superseded, dismissed and expired findings stay hidden", () => {
  const prefs = { ...defaults, reflections: true },
    now = Date.parse("2026-12-12T12:00:00.000Z");
  const r = asRecord("r", "Reflection", "A reflection", {
    title: "Title",
    state: "ready" as const,
    sourceRevision: "1",
    fingerprint: "source",
    expiresAt: "2026-12-13T00:00:00.000Z",
  });
  assert.equal(canShowReflection(r, prefs, now), true);
  assert.equal(
    canShowReflection(
      { ...r, data: { ...r.data, state: "dismissed" } },
      prefs,
      now,
    ),
    false,
  );
  assert.equal(
    canShowReflection(
      { ...r, data: { ...r.data, state: "superseded" } },
      prefs,
      now,
    ),
    false,
  );
  assert.equal(canShowReflection(r, prefs, now + 2 * 86400000), false);
});
