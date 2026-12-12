import type { Edge, Kind, RecordStore, StoredRecord } from "./types";
export interface VisualGraph {
  records: StoredRecord[];
  edges: Edge[];
  matched: number;
  truncated: boolean;
}
export type GraphMode = "all" | "contexts" | "reflections";
const kinds: Kind[] = [
  "Message",
  "Claim",
  "Entity",
  "Attachment",
  "Reflection",
  "EvidenceRequest",
  "Profile",
  "Goal",
  "Habit",
  "Mood",
  "Action",
  "Step",
  "Pattern",
  "Review",
  "Reminder",
  "Reward",
  "Ledger",
  "Conversation",
];
export async function loadVisualGraph(
  store: RecordStore,
  mode: GraphMode,
  text = "",
  focus?: string,
  options: { hops?: number; offset?: number; kind?: Kind } = {},
): Promise<VisualGraph> {
  let matched: StoredRecord[];
  if (focus) {
    const root = await store.get(focus);
    matched = root
      ? [
          root,
          ...(await store.list({
            relatedTo: focus,
            kinds,
            current: false,
            limit: 239,
          })),
        ]
      : [];
  } else {
    matched = await store.list({
      kinds: options.kind
        ? [options.kind]
        : mode === "contexts"
          ? ["Entity"]
          : mode === "reflections"
            ? ["Reflection"]
            : kinds,
      text: text || undefined,
      current: false,
      descending: true,
      limit: 1001,
      offset: options.offset ?? 0,
    });
  }
  const selected = new Map(
    matched
      .slice(0, mode === "all" && !focus ? 220 : 120)
      .map((r) => [r.id, r]),
  );
  if ((focus && options.hops !== 1) || (!focus && mode !== "all")) {
    // Expand real neighbors only; a nearby dot never creates a relationship.
    for (const root of [...selected.values()]) {
      if (selected.size >= 240) break;
      for (const r of await store.list({
        relatedTo: root.id,
        kinds,
        current: false,
        descending: true,
        limit: 60,
      })) {
        if (selected.size >= 240) break;
        selected.set(r.id, r);
      }
    }
  } else if (!text) {
    for (const r of await store.list({ kinds: ["Entity"], limit: 20 }))
      selected.set(r.id, r);
  }
  const records = [...selected.values()],
    edges = await store.connections(records.map((r) => r.id));
  return {
    records,
    edges,
    matched: matched.length,
    truncated:
      matched.length > 220 || matched.length === 1001 || edges.length === 4000,
  };
}
export interface PositionedNode {
  record: StoredRecord;
  x: number;
  y: number;
  degree: number;
}
export function layoutGraph(
  records: StoredRecord[],
  edges: Edge[],
): PositionedNode[] {
  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id));
  const nodes = sorted.map((record, i) => {
    const angle = i * 2.3999632297,
      radius =
        record.kind === "Entity"
          ? 110
          : 45 + 380 * Math.sqrt((i + 1) / Math.max(sorted.length, 1));
    return {
      record,
      x: 500 + Math.cos(angle) * radius,
      y: 500 + Math.sin(angle) * radius,
      degree: degree.get(record.id) ?? 0,
    };
  });
  const byId = new Map(nodes.map((n) => [n.record.id, n]));
  for (let step = 0; step < 90; step++) {
    const forces = nodes.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x,
          dy = nodes[i].y - nodes[j].y,
          d2 = Math.max(80, dx * dx + dy * dy),
          f = 1150 / d2;
        forces[i].x += dx * f;
        forces[i].y += dy * f;
        forces[j].x -= dx * f;
        forces[j].y -= dy * f;
      }
    const index = new Map(nodes.map((n, i) => [n.record.id, i]));
    for (const edge of edges) {
      const a = byId.get(edge.from),
        b = byId.get(edge.to);
      if (!a || !b) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        distance = Math.max(1, Math.hypot(dx, dy)),
        f = (distance - 75) * 0.018;
      const ai = index.get(a.record.id)!,
        bi = index.get(b.record.id)!;
      forces[ai].x += (dx / distance) * f;
      forces[ai].y += (dy / distance) * f;
      forces[bi].x -= (dx / distance) * f;
      forces[bi].y -= (dy / distance) * f;
    }
    nodes.forEach((n, i) => {
      n.x = Math.max(
        35,
        Math.min(
          965,
          n.x + Math.max(-12, Math.min(12, forces[i].x)) + (500 - n.x) * 0.002,
        ),
      );
      n.y = Math.max(
        35,
        Math.min(
          965,
          n.y + Math.max(-12, Math.min(12, forces[i].y)) + (500 - n.y) * 0.002,
        ),
      );
    });
  }
  return nodes;
}
