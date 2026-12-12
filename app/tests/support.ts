import {
  type Edge,
  type RecordStore,
  type Search,
  type StoredRecord,
} from "../src/domain/types";
export class MemoryStore implements RecordStore {
  records = new Map<string, StoredRecord>();
  edges: Edge[] = [];
  version = 0;
  async open() {}
  async get(id: string) {
    return this.records.has(id)
      ? structuredClone(this.records.get(id))
      : undefined;
  }
  async list(f: Search) {
    return [...this.records.values()]
      .filter(
        (r) =>
          (!f.namespace || r.id.startsWith(f.namespace)) &&
          (!f.conversationId || r.data.conversationId === f.conversationId) &&
          (!f.relatedTo ||
            this.edges.some(
              (e) =>
                (e.from === f.relatedTo && e.to === r.id) ||
                (e.to === f.relatedTo && e.from === r.id),
            )) &&
          (!f.kinds || f.kinds.includes(r.kind)) &&
          (f.current === false || r.current) &&
          (!f.from || r.eventAt >= f.from) &&
          (!f.to || r.eventAt < f.to) &&
          (!f.text || r.text.toLowerCase().includes(f.text.toLowerCase())),
      )
      .sort(
        (a, b) =>
          (a.eventAt.localeCompare(b.eventAt) || a.id.localeCompare(b.id)) *
          (f.descending ? -1 : 1),
      )
      .slice(f.offset ?? 0, (f.offset ?? 0) + (f.limit ?? 100))
      .map((r) => structuredClone(r));
  }
  async commit(records: StoredRecord[], edges: Edge[] = []) {
    records.forEach((r) => this.records.set(r.id, structuredClone(r)));
    this.edges.push(...edges);
    this.version++;
  }
  async revision() {
    return String(this.version);
  }
  async connections(ids: string[]) {
    return this.edges.filter((e) => ids.includes(e.from) && ids.includes(e.to));
  }
  async clear() {
    this.records.clear();
    this.edges = [];
    this.version++;
  }
}
export const ids = () => {
  let i = 0;
  return { next: () => `id-${++i}` };
};
export const now = () => "2026-12-12T12:00:00.000Z";
