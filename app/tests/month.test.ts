import { test } from "node:test";
import assert from "node:assert/strict";
import { installMonth } from "../src/domain/install-month";
import { MemoryStore, ids, now } from "./support";
import { Repository } from "../src/domain/repository";
import { loadVisualGraph } from "../src/domain/visual-graph";
import { Life } from "../src/domain/life";
test("month of daily conversations is additive, repeatable and source linked", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const original = await repo.capture("private original", "local");
  const report = await installMonth(store);
  assert.equal(report.records, 224);
  assert.equal((await installMonth(store)).status, "already_imported");
  assert.deepEqual(await store.get(original.id), original);
  const chats = await store.list({ kinds: ["Conversation"] });
  assert.equal(chats.length, 30);
  for (const c of chats) {
    const msgs = await store.list({ kinds: ["Message"], conversationId: c.id });
    assert.deepEqual(
      msgs.map((m) => m.data.role),
      ["user", "assistant", "user"],
    );
    assert.ok(msgs.every((m) => m.synthetic));
  }
  const moods = await store.list({ kinds: ["Mood"] });
  assert.equal(moods.length, 30);
  for (const m of moods) {
    const source = await store.get(m.sourceIds[0]);
    assert.ok(
      source?.text.includes(
        "Mood " + m.data.moodScore + "/5, energy " + m.data.energyScore + "/5",
      ),
    );
  }
  const graph = await loadVisualGraph(store, "all");
  assert.ok(graph.edges.length > 200);
  const patterns = (await repo.searchApproved({ kinds: ["Pattern"] })).records;
  assert.equal(patterns.length, 3);
  const dinner = patterns.find((p) => p.text.includes("ready meal"))!;
  const links = await new Life(repo).traverse(dinner.id, 1, new Set());
  assert.ok(links.records.some((r) => r.text.includes("scrolling")));
  assert.equal(
    (await repo.searchApproved({ kinds: ["Review"] })).records.length,
    7,
  );
  assert.equal(
    (await repo.searchApproved({ kinds: ["Action"] })).records.length,
    20,
  );
  assert.equal(
    (await repo.searchApproved({ kinds: ["Action"], limit: 40 })).records
      .length,
    30,
  );
  assert.equal(
    (await repo.searchApproved({ kinds: ["Habit"] })).records.length,
    2,
  );
  assert.equal(
    (await repo.searchApproved({ kinds: ["Goal"] })).records.length,
    1,
  );
});
