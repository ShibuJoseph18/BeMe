import {
  recordKinds,
  type Edge,
  type RecordStore,
  type Search,
  type StoredRecord,
} from "./types";
export interface Query {
  cypher: string;
  params: Record<string, unknown>;
}
export interface NativeGraph {
  open(): Promise<void>;
  execute(queries: Query[], transaction: boolean): Promise<string>;
  clear(): Promise<void>;
}
const edgeTypes = new Set([
  "SOURCE_OF",
  "ABOUT",
  "SUPERSEDES",
  "EVIDENCE_FOR",
  "SUPPORTED_BY",
  "HAS_CONTEXT",
]);
export class GraphRecordStore implements RecordStore {
  constructor(private native: NativeGraph) {}
  private bridge(): NativeGraph {
    return this.native;
  }
  async open() {
    await this.bridge().open();
    await this.run([
      {
        cypher:
          "CREATE CONSTRAINT beme_record_id IF NOT EXISTS FOR (r:BeMeRecord) REQUIRE r.id IS UNIQUE",
        params: {},
      },
      {
        cypher:
          "CREATE INDEX beme_event_time IF NOT EXISTS FOR (r:BeMeRecord) ON (r.eventAt)",
        params: {},
      },
    ]);
  }
  private async run(
    queries: Query[],
    transaction = false,
  ): Promise<string[][][]> {
    return JSON.parse(await this.bridge().execute(queries, transaction));
  }
  async get(id: string) {
    const result = await this.run([
      {
        cypher: "MATCH (r:BeMeRecord {id: $id}) RETURN r.payload",
        params: { id },
      },
    ]);
    return result[0]?.[0]?.[0]
      ? (JSON.parse(result[0][0][0]) as StoredRecord)
      : undefined;
  }
  async list(filter: Search): Promise<StoredRecord[]> {
    const clauses = ["r.kind IN $kinds"];
    const params: Record<string, unknown> = {
      kinds: filter.kinds ?? [...recordKinds],
    };
    if (filter.conversationId) {
      clauses.push("r.conversationId = $conversationId");
      params.conversationId = filter.conversationId;
    }
    if (filter.namespace) {
      clauses.push("r.id STARTS WITH $namespace");
      params.namespace = filter.namespace;
    }
    if (filter.current !== false) clauses.push("r.current = true");
    if (filter.from) {
      clauses.push("r.eventAt >= $from");
      params.from = filter.from;
    }
    if (filter.to) {
      clauses.push("r.eventAt < $to");
      params.to = filter.to;
    }
    if (filter.text) {
      clauses.push("toLower(r.text) CONTAINS toLower($text)");
      params.text = filter.text;
    }
    params.offset = filter.offset ?? 0;
    params.limit = filter.limit ?? 100;
    const order = filter.descending ? "DESC" : "ASC";
    const match = filter.relatedTo
      ? "MATCH (root:BeMeRecord {id: $relatedTo})-[]-(r:BeMeRecord)"
      : "MATCH (r:BeMeRecord)";
    if (filter.relatedTo) params.relatedTo = filter.relatedTo;
    const result = await this.run([
      {
        cypher: `${match} WHERE ${clauses.join(" AND ")} RETURN DISTINCT r.payload, r.eventAt, r.id ORDER BY r.eventAt ${order}, r.id ${order} SKIP $offset LIMIT $limit`,
        params,
      },
    ]);
    return (result[0] ?? []).map((row) => JSON.parse(row[0]) as StoredRecord);
  }
  async commit(records: StoredRecord[], edges: Edge[] = []) {
    const queries: Query[] = records.map((r) => ({
      cypher:
        "MERGE (r:BeMeRecord {id: $id}) SET r.kind = $kind, r.recordedAt = $recordedAt, r.eventAt = $eventAt, r.text = $text, r.current = $current, r.conversationId = $conversationId, r.payload = $payload",
      params: {
        id: r.id,
        kind: r.kind,
        recordedAt: r.recordedAt,
        eventAt: r.eventAt,
        text: r.text,
        current: r.current,
        conversationId: String(r.data.conversationId ?? ""),
        payload: JSON.stringify(r),
      },
    }));
    for (const e of edges) {
      if (!edgeTypes.has(e.type))
        throw new Error("Unregistered relationship type");
      queries.push({
        cypher: `MATCH (a:BeMeRecord {id: $from}), (b:BeMeRecord {id: $to}) MERGE (a)-[:${e.type}]->(b)`,
        params: { from: e.from, to: e.to },
      });
    }
    queries.push({
      cypher: "MERGE (m:BeMeMeta {id: $id}) SET m.revision = $revision",
      params: { id: "revision", revision: `${Date.now()}-${Math.random()}` },
    });
    await this.run(queries, true);
  }
  async connections(ids: string[]): Promise<Edge[]> {
    if (!ids.length) return [];
    if (ids.length > 500)
      throw new Error("Focus the graph on at most 500 records.");
    const result = await this.run([
      {
        cypher:
          "MATCH (a:BeMeRecord)-[e]->(b:BeMeRecord) WHERE a.id IN $ids AND b.id IN $ids RETURN DISTINCT a.id, b.id, type(e) LIMIT 4000",
        params: { ids },
      },
    ]);
    return (result[0] ?? [])
      .filter((row) => edgeTypes.has(row[2]))
      .map(([from, to, type]) => ({ from, to, type: type as Edge["type"] }));
  }
  async revision() {
    const result = await this.run([
      {
        cypher: "MATCH (m:BeMeMeta {id: $id}) RETURN m.revision",
        params: { id: "revision" },
      },
    ]);
    return result[0]?.[0]?.[0] ?? "empty";
  }
  async clear() {
    await this.bridge().clear();
  }
  async removeDiagnostics(ids: string[]) {
    if (ids.some((id) => !id.startsWith("diagnostic:")))
      throw new Error(
        "Only isolated diagnostic records may be removed by this method.",
      );
    if (ids.length)
      await this.run(
        [
          {
            cypher: "MATCH (r:BeMeRecord) WHERE r.id IN $ids DETACH DELETE r",
            params: { ids },
          },
        ],
        true,
      );
  }
}
