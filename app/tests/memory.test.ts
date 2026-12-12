import assert from "node:assert/strict";
import { test } from "node:test";
import { Repository, type ClaimInput } from "../src/domain/repository";
import { asRecord } from "../src/domain/types";
import { MemoryStore, ids, now } from "./support";
const input = (
  sourceId: string,
  overrides: Partial<ClaimInput> = {},
): ClaimInput => ({
  sourceId,
  text: "Reported uncertainty",
  quote: "I feel uncertain",
  category: "emotion",
  epistemicStatus: "self_report",
  eventAt: null,
  precision: "unknown",
  originalTimeExpression: "",
  ...overrides,
});
test("preserves exact source and event uncertainty; repeated extraction is idempotent", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const m = await repo.capture(
    "I feel uncertain about this change.",
    "approved",
  );
  const [id] = await repo.applyClaims([input(m.id)], new Set([m.id]));
  assert.deepEqual(await repo.applyClaims([input(m.id)], new Set([m.id])), [
    id,
  ]);
  assert.equal(
    (await store.get(m.id))!.text,
    "I feel uncertain about this change.",
  );
  assert.equal((await store.get(id))!.data.occurredAt, null);
  assert.deepEqual(store.edges, [{ from: m.id, to: id, type: "SOURCE_OF" }]);
});
test("rejects fabricated quotes, unknown timestamps and interpretation promoted to a report", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("I feel uncertain", "approved");
  for (const value of [
    input(m.id, { quote: "I was anxious at 9 AM" }),
    input(m.id, { eventAt: now() }),
    input(m.id, { category: "interpretation" }),
  ])
    await assert.rejects(repo.applyClaims([value], new Set([m.id])));
  assert.equal((await store.list({ kinds: ["Claim"] })).length, 0);
});
test("a failed multi-claim patch commits nothing", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("I feel uncertain", "approved");
  await assert.rejects(
    repo.applyClaims(
      [input(m.id), input(m.id, { text: "Other", quote: "not present" })],
      new Set([m.id]),
    ),
  );
  assert.equal((await store.list({ kinds: ["Claim"] })).length, 0);
});
test("phone-only source and all dependent derived records are excluded from API retrieval", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("A private feeling", "local");
  const derived = asRecord(
    "derived",
    "Claim",
    "Private derived meaning",
    {},
    now(),
  );
  derived.sourceIds = [m.id];
  await store.commit([derived]);
  const shared = await repo.capture("A shared moment", "approved");
  assert.deepEqual(
    (await repo.searchApproved({ limit: 40 })).records.map((r) => r.id),
    [shared.id],
  );
});
test("media-dependent replies require fresh media approval rather than leaking through ordinary history", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const attachment = asRecord(
    "photo",
    "Attachment",
    "Private original",
    {},
    now(),
  );
  const reply = asRecord(
    "reply",
    "Message",
    "An observation from the photo",
    { role: "assistant" },
    now(),
  );
  reply.sourceIds = [attachment.id];
  await store.commit([attachment, reply]);
  assert.equal(await repo.isShareable(reply), false);
});
test("correction retires current interpretation and invalidates reflections without rewriting source", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("I feel uncertain", "approved");
  const [old] = await repo.applyClaims([input(m.id)], new Set([m.id]));
  const reflection = await repo.reflection(
    "A change",
    "A tentative observation",
    [old],
    new Set([old]),
  );
  const [current] = await repo.applyClaims(
    [
      input(m.id, {
        text: "Revised interpretation",
        category: "interpretation",
        epistemicStatus: "interpretation",
        supersedes: old,
      }),
    ],
    new Set([m.id, old]),
  );
  assert.equal((await store.get(old))!.current, false);
  assert.equal((await store.get(current))!.current, true);
  assert.equal((await store.get(reflection!.id))!.data.state, "superseded");
  assert.equal((await store.get(m.id))!.text, "I feel uncertain");
  await assert.rejects(
    repo.applyClaims(
      [input(m.id, { text: "Stale correction", supersedes: old })],
      new Set([m.id, old]),
    ),
  );
});
test("dismissed reflections are not regenerated from identical source sets", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("A moment", "approved");
  const r = await repo.reflection(
    "Title",
    "Observation",
    [m.id],
    new Set([m.id]),
  );
  await repo.setReflectionState(r!, "dismissed");
  assert.equal(
    await repo.reflection(
      "Different title",
      "Same support",
      [m.id],
      new Set([m.id]),
    ),
    undefined,
  );
});
test("time-bound retrieval is half-open and paginated with privacy exclusions", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const a = asRecord(
    "a",
    "Message",
    "Earlier",
    { role: "user" },
    "2026-12-06T18:30:00.000Z",
  );
  const b = asRecord(
    "b",
    "Message",
    "Later",
    { role: "user" },
    "2026-12-13T18:30:00.000Z",
  );
  await store.commit([a, b]);
  assert.deepEqual(
    (
      await repo.searchApproved({ from: a.eventAt, to: b.eventAt, limit: 1 })
    ).records.map((r) => r.id),
    ["a"],
  );
});
test("process restart marks unfinished runs interrupted and keeps original messages", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const m = await repo.capture("A thought before closing the app", "approved");
  await store.commit([
    asRecord("run", "AgentRun", "", { status: "running" }, now()),
  ]);
  await repo.recoverInterruptedRuns();
  assert.equal(
    (await store.get(m.id))!.text,
    "A thought before closing the app",
  );
  assert.equal((await store.get(m.id))!.data.processing, "interrupted");
  assert.equal((await store.get("run"))!.data.status, "interrupted");
});
test("a corrected source cannot be reused via an old working summary", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("I feel uncertain", "approved");
  const [old] = await repo.applyClaims([input(m.id)], new Set([m.id]));
  const summary = asRecord(
    "summary",
    "WorkingSummary",
    "Prior interpretation",
    {},
    now(),
  );
  summary.sourceIds = [old];
  await store.commit([summary]);
  await repo.applyClaims(
    [input(m.id, { text: "Updated interpretation", supersedes: old })],
    new Set([m.id, old]),
  );
  assert.equal(await repo.isShareable(summary), false);
});
