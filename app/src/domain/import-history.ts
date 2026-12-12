import type { Edge, RecordStore, StoredRecord } from "./types";
import { asRecord } from "./types";
export interface HistoryDataset {
  id: string;
  synthetic: boolean;
  title: string;
  start: string;
  end: string;
  timezone: string;
  description: string;
  records: StoredRecord[];
  edges: Edge[];
}
export async function importHistory(
  store: RecordStore,
  dataset: HistoryDataset,
) {
  const markerId = `dataset-import:${dataset.id}`;
  const marker = await store.get(markerId);
  if (!dataset.synthetic || !dataset.id.startsWith("persona-shibu-"))
    throw new Error(
      "This importer only accepts the authorized synthetic persona fixture.",
    );
  const allowedKinds = new Set([
    "Message",
    "Claim",
    "Entity",
    "Conversation",
    "Mood",
    "Goal",
    "Habit",
    "Action",
    "Step",
    "Pattern",
    "Review",
  ]);
  const ids = new Set(dataset.records.map((r) => r.id));
  if (ids.size !== dataset.records.length)
    throw new Error("Duplicate record IDs in history.");
  for (const r of dataset.records) {
    if (
      !r.id.startsWith(`${dataset.id}:`) ||
      !r.synthetic ||
      r.datasetId !== dataset.id ||
      !allowedKinds.has(r.kind)
    )
      throw new Error("Unscoped history record.");
    if (
      !Number.isFinite(Date.parse(r.recordedAt)) ||
      !Number.isFinite(Date.parse(r.eventAt))
    )
      throw new Error("Invalid history timestamp.");
    if (r.sourceIds.some((id) => !ids.has(id)))
      throw new Error("Missing original source.");
    if (r.kind === "Claim") {
      const source = dataset.records.find((m) => m.id === r.sourceIds[0]);
      if (
        !source ||
        source.kind !== "Message" ||
        !source.text.includes(String(r.data.quote))
      )
        throw new Error("Claim quote does not match its source.");
    }
  }
  for (const e of dataset.edges)
    if (!ids.has(e.from) || !ids.has(e.to))
      throw new Error("Dangling graph link.");
  if (!marker) {
    // Never overwrite existing records, preferences, credentials or actual journal entries.
    for (const r of dataset.records)
      if (await store.get(r.id))
        throw new Error("History ID collision; no records were changed.");
    const manifest = asRecord(markerId, "Settings", dataset.title, {
      datasetId: dataset.id,
      synthetic: true,
      start: dataset.start,
      end: dataset.end,
      records: dataset.records.length,
      edges: dataset.edges.length,
      description: dataset.description,
    });
    manifest.sharing = "local";
    await store.commit([...dataset.records, manifest], dataset.edges);
  }
  const readBack = await store.list({
    namespace: dataset.id + ":",
    current: false,
    limit: 10000,
  });
  const imported = readBack.filter((r) => r.datasetId === dataset.id);
  if (imported.length !== dataset.records.length)
    throw new Error("History import count did not verify.");
  const first = dataset.records.find((r) => r.kind === "Message")!;
  const linked = await store.list({
    kinds: ["Claim"],
    relatedTo: first.id,
    limit: 40,
  });
  if (!linked.some((r) => r.datasetId === dataset.id))
    throw new Error("History source links did not verify.");
  return {
    datasetId: dataset.id,
    status: marker ? "already_imported" : "imported",
    records: imported.length,
    messages: imported.filter((r) => r.kind === "Message").length,
    claims: imported.filter((r) => r.kind === "Claim").length,
    edges: dataset.edges.length,
    verified: true,
    start: dataset.start,
    end: dataset.end,
  };
}
