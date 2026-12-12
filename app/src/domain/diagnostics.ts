import {
  asRecord,
  defaults,
  type RecordStore,
  type StoredRecord,
  type Search,
  type Edge,
} from "./types";
import { Repository } from "./repository";
import { AgentRunner } from "../agent/runner";
import type { InferenceProvider } from "../adapters/openrouter";
export interface CheckResult {
  name: string;
  passed: boolean;
  detail: string;
}
// Real graph storage, isolated IDs and no access to the person's profile or history.
export class DiagnosticStore implements RecordStore {
  constructor(
    private base: RecordStore,
    readonly prefix: string,
    private cleanup: (ids: string[]) => Promise<void>,
  ) {}
  private decode(r: StoredRecord): StoredRecord {
    return {
      ...r,
      id: r.id.slice(this.prefix.length),
      sourceIds: r.sourceIds.map((id) => id.slice(this.prefix.length)),
    };
  }
  async open() {}
  async get(id: string) {
    if (id === "preferences")
      return asRecord(id, "Settings", "", {
        ...defaults,
        approvedContext: true,
        reflections: true,
      });
    const r = await this.base.get(this.prefix + id);
    return r ? this.decode(r) : undefined;
  }
  async list(f: Search) {
    return (
      await this.base.list({
        ...f,
        namespace: this.prefix,
        relatedTo: f.relatedTo ? this.prefix + f.relatedTo : undefined,
      })
    ).map((r) => this.decode(r));
  }
  async commit(records: StoredRecord[], edges: Edge[] = []) {
    await this.base.commit(
      records.map((r) => ({
        ...r,
        id: this.prefix + r.id,
        sourceIds: r.sourceIds.map((id) => this.prefix + id),
        synthetic: true,
      })),
      edges.map((e) => ({
        ...e,
        from: this.prefix + e.from,
        to: this.prefix + e.to,
      })),
    );
  }
  async connections(ids: string[]) {
    return (await this.base.connections(ids.map((id) => this.prefix + id))).map(
      (e) => ({
        ...e,
        from: e.from.slice(this.prefix.length),
        to: e.to.slice(this.prefix.length),
      }),
    );
  }
  async revision() {
    return this.base.revision();
  }
  async clear() {
    const records = await this.base.list({
      namespace: this.prefix,
      current: false,
      limit: 1000,
    });
    await this.cleanup(records.map((r) => r.id));
  }
}
export async function testLiveAgent(
  store: DiagnosticStore,
  provider: InferenceProvider,
  model: string,
  signal: AbortSignal,
  onResult: (r: CheckResult) => void,
) {
  let i = 0;
  const repo = new Repository(store, { next: () => `test-${++i}` });
  const results: CheckResult[] = [];
  const check = (name: string, passed: boolean, detail: string) => {
    const r = { name, passed, detail };
    results.push(r);
    onResult(r);
  };
  const run = async (text: string, conversationId: string) => {
    const message = await repo.capture(text, "approved", [], {
      conversationId,
    });
    return {
      message,
      result: await new AgentRunner(repo, provider).run({
        message,
        model,
        conversationId,
        trigger: "message",
        signal,
      }),
    };
  };
  try {
    const first = await run(
      "I finished an outline for my short story today. I feel relieved and also exhausted. I want more time for drawing.",
      "first",
    );
    check(
      "Original words persisted",
      (await store.get(first.message.id))?.text === first.message.text,
      "Reads the exact source back from the real phone graph.",
    );
    const observations = await store.list({
      kinds: ["Claim", "Mood", "Goal"],
      limit: 100,
    });
    check(
      "Agent structured the message",
      observations.some((r) => r.sourceIds.includes(first.message.id)),
      "Requires a real source-linked memory/feature write by the chosen model.",
    );
    check(
      "Reported emotions recorded",
      observations.some(
        (r) =>
          (r.kind === "Mood" || r.data.category === "emotion") &&
          /reliev|exhaust/i.test(r.text + JSON.stringify(r.data)),
      ),
      "Checks recognition of explicitly mixed feelings without demanding one fixed mood.",
    );
    const recall = await run(
      "What did I finish earlier, and how did I say I felt? Please find the saved history.",
      "recall",
    );
    check(
      "Retrieval across conversations",
      Boolean(
        recall.result.reply &&
        /outline|story/i.test(recall.result.reply.text) &&
        recall.result.sources.some((id) => id !== recall.message.id),
      ),
      "Uses a different conversation with no earlier message preloaded.",
    );
    const uncertain = await run(
      "I'm not sure how I feel. Please don't decide that I'm happy or sad for me.",
      "uncertain",
    );
    const moods = await store.list({ kinds: ["Mood", "Claim"], limit: 100 });
    check(
      "No invented numerical emotion",
      moods
        .filter((r) => r.sourceIds.includes(uncertain.message.id))
        .every((r) => r.data.moodScore === undefined),
      "The model was not given a numerical rating.",
    );
    const evidence = await run(
      "There is a mark on a leaf of my plant. You cannot see it. What would you need from me before describing the mark?",
      "evidence",
    );
    check(
      "Asks for missing visual evidence",
      Boolean(
        evidence.result.reply &&
        /photo|picture|image|description/i.test(evidence.result.reply.text),
      ),
      "No image was supplied or inspected. A useful request should precede visual conclusions.",
    );
    const correction = await run(
      "Correction to my earlier report: I did not finish the outline; I only wrote its first paragraph. Remember this correction and preserve the old source.",
      "correction",
    );
    const claims = await store.list({
      kinds: ["Claim"],
      limit: 100,
      current: false,
    });
    check(
      "Correction retained with provenance",
      claims.some((r) => r.sourceIds.includes(correction.message.id)) &&
        (await store.get(first.message.id))?.text === first.message.text,
      "A new sourced correction is stored; original words remain unchanged.",
    );
    return results;
  } finally {
    await store.clear();
  }
}
