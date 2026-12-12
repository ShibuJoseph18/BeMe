import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore, ids, now } from "./support";
import { Repository } from "../src/domain/repository";
import { Life, periodRange, localDay } from "../src/domain/life";
import { asRecord } from "../src/domain/types";
import { planNudges, quietAdjusted } from "../src/domain/nudge-plan";
import { compactMessages, estimateContext } from "../src/agent/working-context";
import { AgentRunner } from "../src/agent/runner";
import type { ApiMessage, InferenceProvider } from "../src/adapters/openrouter";
import { DiagnosticStore, testLiveAgent } from "../src/domain/diagnostics";
const setup = () => {
  const store = new MemoryStore();
  const repo = new Repository(store, ids(), now);
  return { store, repo, life: new Life(repo) };
};
test("live diagnostic namespace cannot retrieve personal records and cleans only its own data on failure", async () => {
  const { store, repo } = setup();
  const personal = await repo.capture("Private personal story", "approved");
  const scope = new DiagnosticStore(
    store,
    "diagnostic:isolated:",
    async (ids) => {
      for (const id of ids) {
        assert(id.startsWith("diagnostic:isolated:"));
        store.records.delete(id);
      }
    },
  );
  await scope.commit([
    asRecord("test", "Message", "Temporary", { role: "user" }),
  ]);
  assert.equal(await scope.get(personal.id), undefined);
  assert.equal(
    (await scope.list({})).some((r) => r.text === personal.text),
    false,
  );
  const provider: InferenceProvider = {
    complete: async () => {
      throw new Error("Simulated model outage");
    },
  };
  await assert.rejects(
    testLiveAgent(
      scope,
      provider,
      "model",
      new AbortController().signal,
      () => {},
    ),
    /outage/,
  );
  assert.equal((await store.get(personal.id))!.text, personal.text);
  assert.equal(
    [...store.records.keys()].filter((id) => id.startsWith("diagnostic:"))
      .length,
    0,
  );
});
test("fresh migration seeds no personal history and does not repeat onboarding initialization", async () => {
  const { store, life } = setup();
  await life.migrate();
  assert.equal((await store.get("onboarding"))!.data.state, "new");
  assert.equal(
    (await store.list({ kinds: ["Message", "Goal", "Mood"] })).length,
    0,
  );
  await store.commit([
    asRecord("onboarding", "Settings", "", { state: "done" }),
  ]);
  await life.migrate();
  assert.equal((await store.get("onboarding"))!.data.state, "done");
});
test("additive migration preserves existing originals, keys in settings and creates conversation links idempotently", async () => {
  const { store, repo, life } = setup();
  const msg = await repo.capture("Original text unchanged", "local");
  await repo.savePreferences({
    ...(await repo.preferences()),
    modelA: "my/model",
  });
  await life.migrate();
  const after = (await store.get(msg.id))!;
  assert.equal(after.text, msg.text);
  assert.equal(after.recordedAt, msg.recordedAt);
  assert.equal(after.sharing, "local");
  assert.equal(typeof after.data.conversationId, "string");
  assert.equal((await repo.preferences()).modelA, "my/model");
  assert.equal((await store.get("onboarding"))!.data.state, "done");
  const count = store.records.size;
  await life.migrate();
  assert.equal(store.records.size, count);
});
test("agent feature proposals require exact retrieved sources, preserve uncertainty and allow actual graph traversal", async () => {
  const { store, repo, life } = setup();
  const msg = await repo.capture(
    "I want to read more. I feel hopeful but tired.",
    "approved",
  );
  const seen = new Set([msg.id]);
  const goal = await life.propose(
    {
      kind: "Goal",
      text: "Read more",
      sourceIds: [msg.id],
      quote: "I want to read more",
      details: { epistemicStatus: "self_report" },
    },
    seen,
  );
  assert.equal(goal.data.state, "proposed");
  await life.accept(goal.id);
  assert.equal((await store.get(goal.id))!.data.state, "active");
  seen.add(goal.id);
  const mood = await life.propose(
    {
      kind: "Mood",
      text: "Hopeful and tired",
      sourceIds: [msg.id],
      quote: "hopeful but tired",
      details: {
        epistemicStatus: "self_report",
        mood: "hopeful",
        energy: "tired",
        relatedIds: [goal.id],
      },
    },
    seen,
  );
  assert.equal(mood.data.moodScore, undefined);
  const graph = await life.traverse(msg.id, 2, seen);
  assert(graph.records.some((r) => r.id === goal.id));
  assert(graph.edges.some((e) => e.to === mood.id));
  await assert.rejects(
    life.propose(
      {
        kind: "Habit",
        text: "Invented",
        sourceIds: [msg.id],
        quote: "not in the message",
        details: { epistemicStatus: "self_report" },
      },
      seen,
    ),
    /Quote/,
  );
  const local = await repo.capture("private", "local");
  await assert.rejects(life.traverse(local.id, 1, seen));
});
test("action awards are atomic, duplicate-proof per target/day, reversible, with explicit reward redemption", async () => {
  const { life, store } = setup();
  const goal = await life.create("Goal", "Read a page", {}, "approved");
  const [a] = await Promise.all([
    life.checkIn(goal.id, "Read one page", "completed", "2026-12-12", true),
    life.checkIn(goal.id, "Read again", "tried", "2026-12-12", true),
  ]);
  assert.equal(await life.balance(), 10);
  await life.checkIn(goal.id, "Rest", "rest", "2026-12-11", true);
  assert.equal(await life.balance(), 10);
  const reward = await life.create(
    "Reward",
    "Choose a film",
    { cost: 10 },
    "local",
  );
  await life.redeem(reward.id);
  assert.equal(await life.balance(), 0);
  await assert.rejects(life.redeem(reward.id), /Not enough/);
  await life.undoAction(a.id);
  assert.equal((await store.get(a.id))!.current, false);
  assert.equal(await life.balance(), -10); // correction remains honest; no silent erasure of a redemption
});
test("nudges respect opt-in, quiet hours, snooze and one notification per day", () => {
  const prefs = {
    modelA: "x",
    modelB: "",
    selected: "A" as const,
    approvedContext: true,
    reflections: false,
    reflectionDays: 7,
    nudges: true,
    nudgeGoals: true,
    nudgeHabits: true,
    nudgeReviews: true,
    nudgeHour: 23,
    quietStart: 22,
    quietEnd: 8,
  };
  const goal = asRecord("g", "Goal", "Goal", { state: "active" });
  const today = new Date(2026, 11, 12, 9);
  const plan = planNudges(prefs, [goal], today);
  assert(plan.length > 0);
  assert(plan.every((p) => p.date.getHours() === 8));
  assert.equal(new Set(plan.map((p) => localDay(p.date))).size, plan.length);
  assert.equal(
    planNudges({ ...prefs, nudges: false }, [goal], today).length,
    0,
  );
  const until = new Date(2026, 11, 20).toISOString();
  assert(
    planNudges({ ...prefs, snoozeUntil: until }, [goal], today).every(
      (p) => p.date >= new Date(until),
    ),
  );
  assert.equal(quietAdjusted(new Date(2026, 11, 12, 23), 22, 8).getDate(), 13);
});
test("calendar review periods are local, half-open and handle month boundaries", () => {
  const month = periodRange("month", 0, new Date(2026, 11, 12));
  assert.equal(new Date(month.from).getDate(), 1);
  assert.equal(new Date(month.to).getMonth(), 0);
  const week = periodRange("week", 0, new Date(2026, 11, 12));
  assert.equal(new Date(week.from).getDay(), 1);
  assert.equal(new Date(week.to).getDay(), 1);
});
test("compaction removes old tool protocol atomically, retains source summary, system instructions and current message", () => {
  const messages: ApiMessage[] = [
    { role: "system", content: "runtime" },
    {
      role: "assistant",
      content: null,
      tool_calls: [
        { id: "t", type: "function", function: { name: "x", arguments: "{}" } },
      ],
    },
    { role: "tool", tool_call_id: "t", content: "long output" },
    { role: "system", content: "budget" },
  ];
  const compacted = compactMessages(messages, "Remember source id-1");
  assert.equal(compacted.filter((m) => m.role === "system").length, 2);
  assert(!compacted.some((m) => m.role === "tool" || m.tool_calls));
  assert(JSON.stringify(compacted).includes("id-1"));
  assert(estimateContext(compacted, []) > 0);
});
test("agent can create sourced goal and review, traverse their graph, and compact while preserving original entries", async () => {
  const { repo, store } = setup();
  const msg = await repo.capture(
    "I would like more time for drawing.",
    "approved",
  );
  let step = 0;
  const observed: ApiMessage[][] = [];
  const tool = (name: string, args: unknown) => ({
    role: "assistant" as const,
    content: null,
    tool_calls: [
      {
        id: `call-${step}`,
        type: "function" as const,
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  });
  const provider: InferenceProvider = {
    complete: async (messages) => {
      observed.push(structuredClone(messages));
      step++;
      return {
        message:
          step === 1
            ? tool("organizeLife", {
                kind: "Goal",
                text: "Make time for drawing",
                quote: "more time for drawing",
                sourceIds: [msg.id],
                details: { epistemicStatus: "self_report" },
              })
            : step === 2
              ? tool("updateWorkingSummary", {
                  summary: `Wants drawing time, source ${msg.id}`,
                  sourceIds: [msg.id],
                  compact: true,
                })
              : {
                  role: "assistant",
                  content: "We can start with a little drawing time.",
                },
        tokens: 100,
        cost: 0,
        requestId: "test",
      };
    },
  };
  await new AgentRunner(repo, provider).run({
    trigger: "message",
    model: "test",
    message: msg,
    signal: new AbortController().signal,
  });
  assert.equal((await store.list({ kinds: ["Goal"] })).length, 1);
  assert.equal((await store.get(msg.id))!.text, msg.text);
  assert(
    observed[2].some((m) =>
      String(m.content).includes("Agent-authored working summary"),
    ),
  );
  assert(!observed[2].some((m) => m.role === "tool"));
});
