import { importHistory, type HistoryDataset } from "./import-history";
import type { RecordStore } from "./types";
import month from "./month.json";
export async function installMonth(store: RecordStore) {
  const result = await importHistory(store, month as HistoryDataset);
  const groups = await store.list({
    namespace: month.id + ":",
    kinds: ["Conversation"],
    limit: 31,
    current: false,
  });
  if (groups.length !== 30 || result.messages !== 90)
    throw new Error("Incomplete month.");
  return result;
}
