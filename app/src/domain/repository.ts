import { z } from "zod";
import {
  asRecord,
  defaults,
  recordKinds,
  type Edge,
  type Message,
  type Preferences,
  type RecordStore,
  type Reflection,
  type Search,
  type StoredRecord,
} from "./types";
export const claimInput = z.object({
  text: z.string().min(1).max(3000),
  sourceId: z.string(),
  quote: z.string().min(1),
  category: z.enum([
    "event",
    "thought",
    "emotion",
    "intention",
    "interpretation",
  ]),
  epistemicStatus: z.enum(["self_report", "interpretation"]),
  eventAt: z.string().datetime().nullable(),
  precision: z.enum(["exact", "approximate", "day", "unknown"]),
  originalTimeExpression: z.string().max(300),
  supersedes: z.string().optional(),
});
export type ClaimInput = z.infer<typeof claimInput>;
export class Repository {
  private writeTail: Promise<unknown> = Promise.resolve();
  constructor(
    readonly store: RecordStore,
    readonly ids: { next(): string },
    readonly now: () => string = () => new Date().toISOString(),
  ) {}
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.writeTail.then(fn);
    this.writeTail = task.catch(() => undefined);
    return task;
  }
  async preferences(): Promise<Preferences> {
    return {
      ...defaults,
      ...((await this.store.get("preferences"))?.data ?? {}),
    };
  }
  async savePreferences(value: Preferences) {
    await this.serial(() =>
      this.store.commit([
        asRecord("preferences", "Settings", "", value, this.now()),
      ] as StoredRecord[]),
    );
  }
  async capture(
    text: string,
    sharing: "approved" | "local",
    attachmentIds: string[] = [],
    metadata: Record<string, unknown> = {},
  ): Promise<Message> {
    const msg = asRecord(
      this.ids.next(),
      "Message",
      text,
      { role: "user" as const, processing: "pending" as const, attachmentIds },
      this.now(),
    );
    msg.sharing = sharing;
    Object.assign(msg.data, metadata);
    await this.serial(() =>
      this.store.commit([msg] as StoredRecord[], [
        ...attachmentIds.map((id) => ({
          from: id,
          to: msg.id,
          type: "EVIDENCE_FOR" as const,
        })),
        ...(metadata.conversationId
          ? [
              {
                from: msg.id,
                to: String(metadata.conversationId),
                type: "HAS_CONTEXT" as const,
              },
            ]
          : []),
      ]),
    );
    return msg;
  }
  async assistant(
    text: string,
    sourceIds: string[],
    runId: string,
  ): Promise<Message> {
    const msg = asRecord(
      this.ids.next(),
      "Message",
      text,
      {
        role: "assistant" as const,
        processing: "completed" as const,
        attachmentIds: [],
        runId,
      },
      this.now(),
    );
    msg.sourceIds = sourceIds;
    await this.serial(() => this.store.commit([msg] as StoredRecord[]));
    return msg;
  }
  async captureVoice(
    attachmentId: string,
    text: string,
    sharing: "approved" | "local",
    automatic = false,
  ): Promise<Message> {
    if (!text.trim() || text.length > 16000)
      throw new Error("Review the transcript before sending.");
    return this.serial(async () => {
      const attachment = await this.store.get(attachmentId);
      if (
        !attachment ||
        attachment.kind !== "Attachment" ||
        attachment.data.origin !== "recording"
      )
        throw new Error("Recording is unavailable.");
      const msg = asRecord(
        this.ids.next(),
        "Message",
        text.trim(),
        {
          role: "user" as const,
          processing: "pending" as const,
          attachmentIds: [attachmentId],
          inputMethod: "voice",
          ...(automatic
            ? { automaticTranscript: true }
            : { reviewedAt: this.now() }),
          recordingAt: attachment.recordedAt,
        },
        this.now(),
      );
      msg.sharing = sharing;
      // Audio is a private source edge. The user explicitly shares the transcript independently.
      await this.store.commit([msg] as StoredRecord[], [
        { from: attachmentId, to: msg.id, type: "SOURCE_OF" },
      ]);
      return msg;
    });
  }
  async markProcessed(message: Message, status: "completed" | "interrupted") {
    await this.serial(async () => {
      const r = await this.store.get(message.id);
      if (r)
        await this.store.commit([
          { ...r, data: { ...r.data, processing: status } },
        ]);
    });
  }
  async isShareable(
    record: StoredRecord,
    visited = new Set<string>(),
  ): Promise<boolean> {
    if (
      record.sharing !== "approved" ||
      !record.current ||
      visited.has(record.id) ||
      record.kind === "Attachment"
    )
      return false;
    visited.add(record.id);
    for (const id of record.sourceIds) {
      const source = await this.store.get(id);
      if (!source || !(await this.isShareable(source, new Set(visited))))
        return false;
    }
    return true;
  }
  async recoverInterruptedRuns() {
    await this.serial(async () => {
      const runs = await this.store.list({ kinds: ["AgentRun"], limit: 10000 });
      const messages = await this.store.list({
        kinds: ["Message"],
        limit: 10000,
      });
      const records: StoredRecord[] = runs
        .filter((r) => r.data.status === "running")
        .map((r) => ({ ...r, data: { ...r.data, status: "interrupted" } }));
      records.push(
        ...messages
          .filter(
            (r) => r.data.role === "user" && r.data.processing === "pending",
          )
          .map((r) => ({
            ...r,
            data: { ...r.data, processing: "interrupted" },
          })),
      );
      if (records.length) await this.store.commit(records);
    });
  }
  async keepLocal(id: string) {
    await this.serial(async () => {
      const source = await this.store.get(id);
      if (!source) throw new Error("Record no longer exists.");
      const reflections = await this.store.list({
        kinds: ["Reflection"],
        limit: 10000,
      });
      await this.store.commit([
        { ...source, sharing: "local" },
        ...reflections
          .filter((r) =>
            ["ready", "shown", "opened"].includes(String(r.data.state)),
          )
          .map((r) => ({ ...r, data: { ...r.data, state: "superseded" } })),
      ]);
    });
  }
  async searchApproved(filter: Search): Promise<{
    records: StoredRecord[];
    nextOffset: number | null;
    coverage: string;
  }> {
    if (filter.relatedTo) {
      const root = await this.store.get(filter.relatedTo);
      if (!root || !(await this.isShareable(root)))
        return {
          records: [],
          nextOffset: null,
          coverage: "No permitted relationship root.",
        };
    }
    const limit = Math.min(Math.max(filter.limit ?? 20, 1), 40),
      offset = Math.max(filter.offset ?? 0, 0);
    const raw = await this.store.list({
        ...filter,
        kinds: (filter.kinds ?? [...recordKinds]).filter(
          (k) =>
            ![
              "Settings",
              "AgentRun",
              "Attachment",
              "VocabularyProposal",
            ].includes(k),
        ),
        limit,
        offset,
      }),
      records: StoredRecord[] = [];
    for (const r of raw) {
      if (
        (await this.isShareable(r)) &&
        !(r.kind === "Message" && r.data.role !== "user")
      )
        records.push(r);
    }
    return {
      records,
      nextOffset: raw.length === limit ? offset + raw.length : null,
      coverage:
        "Only shared, currently recorded information. Missing reports are unknown; follow the cursor for more.",
    };
  }
  async applyClaims(
    items: ClaimInput[],
    allowedIds: Set<string>,
  ): Promise<string[]> {
    return this.serial(async () => {
      const records: StoredRecord[] = [],
        edges: Edge[] = [],
        ids: string[] = [],
        corrected = new Set<string>();
      const existing = await this.store.list({
        kinds: ["Claim"],
        limit: 10000,
        current: false,
      });
      for (const item of items) {
        const input = claimInput.parse(item);
        if (!allowedIds.has(input.sourceId))
          throw new Error("Retrieve the source before using it.");
        const source = await this.store.get(input.sourceId);
        if (
          !source ||
          source.kind !== "Message" ||
          source.data.role !== "user" ||
          !(await this.isShareable(source))
        )
          throw new Error("Source is unavailable for this run.");
        if (!source.text.includes(input.quote))
          throw new Error("Quote must occur exactly in the source message.");
        if (
          input.category === "interpretation" &&
          input.epistemicStatus !== "interpretation"
        )
          throw new Error("Interpretations must remain labelled.");
        if (input.precision === "exact" && !input.eventAt)
          throw new Error("Exact time requires a timestamp.");
        if (input.precision === "unknown" && input.eventAt)
          throw new Error("Unknown event time must stay null.");
        const identity = JSON.stringify([
          input.sourceId,
          input.quote,
          input.category,
          input.text,
          input.supersedes,
        ]);
        const duplicate = [...existing, ...records].find(
          (r) => r.data.identity === identity,
        );
        if (duplicate) {
          ids.push(duplicate.id);
          continue;
        }
        const claim = asRecord(
          this.ids.next(),
          "Claim",
          input.text,
          { ...input, identity, occurredAt: input.eventAt },
          this.now(),
        );
        claim.eventAt = input.eventAt ?? source.eventAt;
        claim.sourceIds = [source.id];
        records.push(claim as StoredRecord);
        ids.push(claim.id);
        edges.push({ from: source.id, to: claim.id, type: "SOURCE_OF" });
        if (input.supersedes) {
          const old = await this.store.get(input.supersedes);
          if (
            !old ||
            old.kind !== "Claim" ||
            !old.current ||
            corrected.has(old.id) ||
            !allowedIds.has(old.id) ||
            !(await this.isShareable(old))
          )
            throw new Error("Retrieve the current claim before correcting it.");
          corrected.add(old.id);
          records.push({ ...old, current: false });
          edges.push({ from: claim.id, to: old.id, type: "SUPERSEDES" });
        }
      }
      if (records.length) {
        const reflections = await this.store.list({
          kinds: ["Reflection"],
          limit: 10000,
        });
        records.push(
          ...reflections
            .filter((r) =>
              ["ready", "shown", "opened"].includes(String(r.data.state)),
            )
            .map((r) => ({ ...r, data: { ...r.data, state: "superseded" } })),
        );
        await this.store.commit(records, edges);
      }
      return ids;
    });
  }
  async reflection(
    title: string,
    text: string,
    sourceIds: string[],
    allowedIds: Set<string>,
  ): Promise<Reflection | undefined> {
    return this.serial(async () => {
      if (!sourceIds.length || sourceIds.some((id) => !allowedIds.has(id)))
        throw new Error("Reflection needs retrieved sources.");
      for (const id of sourceIds) {
        const source = await this.store.get(id);
        if (!source || !(await this.isShareable(source)) || !source.current)
          throw new Error("Reflection source unavailable.");
      }
      const fingerprint = [...sourceIds].sort().join("|");
      const previous = await this.store.list({
        kinds: ["Reflection"],
        limit: 10000,
      });
      if (
        previous.some(
          (r) =>
            r.data.fingerprint === fingerprint && r.data.state !== "superseded",
        )
      )
        return undefined;
      const r = asRecord(
        this.ids.next(),
        "Reflection",
        text,
        {
          title,
          state: "ready" as const,
          sourceRevision: await this.store.revision(),
          fingerprint,
          expiresAt: new Date(
            Date.parse(this.now()) + 7 * 86400000,
          ).toISOString(),
        },
        this.now(),
      );
      r.sourceIds = sourceIds;
      await this.store.commit(
        [r] as StoredRecord[],
        sourceIds.map((id) => ({ from: r.id, to: id, type: "SUPPORTED_BY" })),
      );
      return r;
    });
  }
  async setReflectionState(
    record: Reflection,
    state: Reflection["data"]["state"],
  ) {
    await this.serial(async () => {
      const r = await this.store.get(record.id);
      if (r && r.data.state !== "superseded")
        await this.store.commit([{ ...r, data: { ...r.data, state } }]);
    });
  }
}
