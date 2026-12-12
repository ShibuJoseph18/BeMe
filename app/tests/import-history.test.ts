import assert from "node:assert/strict";
import { test } from "node:test";
import fixture from "./fixtures/persona-history.json";
import {
  importHistory,
  type HistoryDataset,
} from "../src/domain/import-history";
import { asRecord } from "../src/domain/types";
import { MemoryStore } from "./support";
const dataset = fixture as HistoryDataset;
test("curated history imports into ordinary graph records, preserving existing real data and preferences", async () => {
  const store = new MemoryStore();
  const actual = asRecord(
    "actual-entry",
    "Message",
    "An actual journal entry",
    { role: "user" },
  );
  const prefs = asRecord("preferences", "Settings", "", {
    modelA: "my-selected-model",
    approvedContext: false,
  });
  await store.commit([actual, prefs]);
  const result = await importHistory(store, dataset);
  assert.equal(result.messages, 124);
  assert.equal(result.claims, 313);
  assert.equal(result.records, 445);
  assert.deepEqual(await store.get(actual.id), actual);
  assert.deepEqual(await store.get(prefs.id), prefs);
  assert.equal(store.edges.length, 712);
  assert.equal(result.verified, true);
  assert.equal(
    (await importHistory(store, dataset)).status,
    "already_imported",
  );
  assert.equal(store.edges.length, 712);
  assert.equal(store.records.size, 448);
});
test("timeline covers 42 local dates without inventing later outcomes today", () => {
  const messages = dataset.records.filter((r) => r.kind === "Message");
  assert.equal(new Set(messages.map((r) => r.data.localDate)).size, 42);
  assert.equal(
    messages.filter((r) => r.data.localDate === "2026-12-12").length,
    1,
  );
  assert.ok(
    messages.every(
      (r) => Date.parse(r.recordedAt) <= Date.parse("2026-12-11T21:00:00.000Z"),
    ),
  );
  assert.ok(
    dataset.records.every((r) => r.synthetic && r.datasetId === dataset.id),
  );
});
test("fixture corrections preserve the prior source, and counts can exclude its old interpretation", () => {
  const correction = dataset.edges.find((e) => e.type === "SUPERSEDES")!;
  const previous = dataset.records.find((r) => r.id === correction.to)!,
    current = dataset.records.find((r) => r.id === correction.from)!;
  assert.equal(previous.current, false);
  assert.equal(current.current, true);
  assert.notEqual(current.sourceIds[0], previous.sourceIds[0]);
  assert.ok(
    dataset.records.some((r) => r.id === previous.sourceIds[0] && r.current),
  );
});
test("malformed or colliding imports fail without partial journal writes", async () => {
  const store = new MemoryStore();
  const first = dataset.records[0];
  await store.commit([
    { ...first, text: "Existing record that must not be overwritten" },
  ]);
  await assert.rejects(importHistory(store, dataset), /collision/);
  assert.equal(store.records.size, 1);
  assert.equal(
    (await store.get(first.id))!.text,
    "Existing record that must not be overwritten",
  );
  const bad = structuredClone(dataset);
  bad.edges[0].to = "missing-source";
  await assert.rejects(importHistory(new MemoryStore(), bad), /Dangling/);
});
