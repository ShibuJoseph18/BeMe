import { z } from "zod";
import { asRecord, recordKinds, type Kind, type StoredRecord } from "./types";
import type { Repository } from "./repository";

export const lifeKinds = [
  "Profile",
  "Goal",
  "Habit",
  "Mood",
  "Action",
  "Step",
  "Pattern",
  "Review",
  "Reminder",
] as const;
export const lifeInput = z.object({
  kind: z.enum(lifeKinds),
  text: z.string().min(1).max(3000),
  sourceIds: z.array(z.string()).min(1).max(30),
  quote: z.string().min(1).max(3000),
  targetId: z.string().optional(),
  eventAt: z.string().datetime().optional(),
  details: z
    .object({
      title: z.string().max(120).optional(),
      why: z.string().max(1000).optional(),
      start: z.string().optional(),
      end: z.string().optional(),
      cue: z.string().max(500).optional(),
      replacement: z.string().max(500).optional(),
      plan: z.string().max(1000).optional(),
      resources: z.array(z.string().max(1000)).max(10).optional(),
      relatedIds: z.array(z.string()).max(20).optional(),
      mood: z.string().max(80).optional(),
      energy: z.string().max(80).optional(),
      epistemicStatus: z
        .enum(["self_report", "interpretation"])
        .default("self_report"),
      outcome: z
        .enum([
          "planned",
          "tried",
          "completed",
          "rest",
          "not_completed",
          "unknown",
        ])
        .optional(),
      period: z.enum(["week", "month", "comparison", "custom"]).optional(),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
      counterexampleIds: z.array(z.string()).max(10).optional(),
      at: z.string().datetime().optional(),
    })
    .default({ epistemicStatus: "self_report" }),
});
export type LifeInput = z.infer<typeof lifeInput>;
export class Life {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(readonly repo: Repository) {}
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.tail.then(fn);
    this.tail = p.catch(() => undefined);
    return p;
  }
  async migrate() {
    if (await this.repo.store.get("migration-v3")) return;
    const prefs = await this.repo.preferences(),
      existing = await this.repo.store.list({ kinds: ["Message"], limit: 1 });
    const prior = asRecord(
      "migration-v3-backup",
      "Settings",
      "Pre-update preferences",
      { ...prefs },
      this.repo.now(),
    );
    prior.sharing = "local";
    // Reindex existing messages without changing IDs, text, timestamps or provenance.
    const groups = new Map<string, StoredRecord>();
    for (let offset = 0; ; offset += 300) {
      const page = await this.repo.store.list({
        kinds: ["Message"],
        limit: 300,
        offset,
        current: false,
      });
      const updates: StoredRecord[] = [];
      for (const r of page)
        if (!r.data.conversationId) {
          const day = localDay(new Date(r.recordedAt)),
            id = `legacy:${r.synthetic ? "sample:" : ""}${day}`;
          if (!groups.has(id)) {
            const group = asRecord(
              id,
              "Conversation",
              `${r.synthetic ? "Sample history" : "Conversation"} · ${day}`,
              { legacy: true, inputKinds: [], state: "active" },
              r.recordedAt,
            );
            group.sharing = "local";
            groups.set(id, group);
          }
          updates.push({ ...r, data: { ...r.data, conversationId: id } });
        }
      if (updates.length)
        await this.repo.store.commit(
          [...groups.values(), ...updates],
          updates.map((r) => ({
            from: r.id,
            to: String(r.data.conversationId),
            type: "HAS_CONTEXT",
          })),
        );
      if (page.length < 300) break;
    }
    await this.repo.store.commit([
      prior,
      asRecord(
        "migration-v3",
        "Settings",
        "Additive feature migration",
        { version: 3, returningUser: existing.length > 0 },
        this.repo.now(),
      ),
    ]);
    if (!(await this.repo.store.get("onboarding")))
      await this.repo.store.commit([
        asRecord(
          "onboarding",
          "Settings",
          "",
          { state: existing.length ? "done" : "new" },
          this.repo.now(),
        ),
      ]);
  }
  async basicProfile(
    input: { name: string; age?: string; city?: string; language: string },
    sharing: "local" | "approved",
  ) {
    const old = await this.repo.store.get("profile");
    const source = await this.repo.capture(
      `About me: ${JSON.stringify(input)}`,
      sharing,
    );
    const r = asRecord(
      "profile",
      "Profile",
      input.name,
      { ...input, state: "confirmed" },
      this.repo.now(),
    );
    r.sharing = sharing;
    r.sourceIds = [source.id];
    const records: StoredRecord[] = [r];
    if (old) records.push({ ...old, id: this.repo.ids.next(), current: false });
    await this.repo.store.commit(records, [
      { from: source.id, to: r.id, type: "SOURCE_OF" },
    ]);
    return r;
  }
  async propose(raw: LifeInput, seen: Set<string>): Promise<StoredRecord> {
    const input = lifeInput.parse(raw);
    for (const id of [
      ...input.sourceIds,
      ...(input.details.relatedIds ?? []),
      ...(input.details.counterexampleIds ?? []),
      ...(input.targetId ? [input.targetId] : []),
    ]) {
      const source = await this.repo.store.get(id);
      if (!seen.has(id) || !source || !(await this.repo.isShareable(source)))
        throw new Error(
          "Retrieve each permitted source and target before linking it.",
        );
    }
    const sources = await Promise.all(
      input.sourceIds.map((id) => this.repo.store.get(id)),
    );
    if (
      !sources.some(
        (s) =>
          s?.kind === "Message" &&
          !s.data.command &&
          s.data.role === "user" &&
          s.text.includes(input.quote),
      )
    )
      throw new Error("Quote must occur exactly in a retrieved user message.");
    if (
      input.kind === "Reminder" &&
      (!input.details.at ||
        Date.parse(input.details.at) <= Date.parse(this.repo.now()))
    )
      throw new Error("A reminder needs a future time.");
    const identity = JSON.stringify(input);
    const previous = await this.repo.store.list({
      kinds: [input.kind],
      limit: 10000,
    });
    const duplicate = previous.find((r) => r.data.identity === identity);
    if (duplicate) return duplicate;
    const automatic = input.kind === "Mood";
    const r = asRecord(
      this.repo.ids.next(),
      input.kind,
      input.text,
      {
        ...input.details,
        targetId: input.targetId,
        quote: input.quote,
        identity,
        state: automatic ? "recorded" : "proposed",
      },
      this.repo.now(),
    );
    r.eventAt = input.eventAt ?? sources[0]!.eventAt;
    r.sourceIds = input.sourceIds;
    await this.repo.store.commit(
      [r],
      [
        ...input.sourceIds.map((from) => ({
          from,
          to: r.id,
          type: "SOURCE_OF" as const,
        })),
        ...[
          ...(input.details.relatedIds ?? []),
          ...(input.targetId ? [input.targetId] : []),
        ].map((to) => ({ from: r.id, to, type: "ABOUT" as const })),
        ...(input.details.counterexampleIds ?? []).map((to) => ({
          from: r.id,
          to,
          type: "SUPPORTED_BY" as const,
        })),
      ],
    );
    return r;
  }
  async accept(id: string, state = "active") {
    return this.serial(async () => {
      const r = await this.repo.store.get(id);
      if (!r) throw new Error("This item was deleted.");
      if (r.data.targetId && ["Goal", "Habit", "Profile"].includes(r.kind)) {
        const old = await this.repo.store.get(String(r.data.targetId));
        if (old && old.kind === r.kind)
          await this.repo.store.commit(
            [{ ...old, current: false }],
            [{ from: r.id, to: old.id, type: "SUPERSEDES" }],
          );
      }
      await this.repo.store.commit([
        { ...r, data: { ...r.data, state, confirmedAt: this.repo.now() } },
      ]);
    });
  }
  async create(
    kind: Kind,
    text: string,
    details: Record<string, unknown>,
    sharing: "approved" | "local",
  ) {
    if (!text.trim()) throw new Error("Give this a name or description.");
    for (const value of [details.start, details.end])
      if (
        value &&
        (typeof value !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          Number.isNaN(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
      )
        throw new Error("Use valid goal dates in YYYY-MM-DD format.");
    if (
      details.start &&
      details.end &&
      String(details.start) > String(details.end)
    )
      throw new Error("Target date should follow the start date.");
    const source = await this.repo.capture(text.trim(), sharing);
    const r = asRecord(
      this.repo.ids.next(),
      kind,
      text.trim(),
      { ...details, state: "active", confirmedAt: this.repo.now() },
      this.repo.now(),
    );
    r.sharing = sharing;
    r.sourceIds = [source.id];
    await this.repo.store.commit(
      [r],
      [{ from: source.id, to: r.id, type: "SOURCE_OF" }],
    );
    return r;
  }
  async checkIn(
    targetId: string,
    text: string,
    outcome: string,
    day: string,
    points: boolean,
  ) {
    return this.serial(async () => {
      const target = await this.repo.store.get(targetId);
      if (
        !target ||
        !["Goal", "Habit", "Step"].includes(target.kind) ||
        target.data.state !== "active"
      )
        throw new Error("Choose an active goal, habit or step.");
      const source = await this.repo.capture(text, target.sharing);
      const action = asRecord(
        this.repo.ids.next(),
        "Action",
        text,
        {
          targetId,
          outcome,
          day,
          epistemicStatus: "self_report",
          state: "recorded",
        },
        this.repo.now(),
      );
      action.sharing = target.sharing;
      action.sourceIds = [source.id];
      const ledgerId = `award:${targetId}:${day}`,
        records: StoredRecord[] = [action];
      if (
        points &&
        ["tried", "completed"].includes(outcome) &&
        !(await this.repo.store.get(ledgerId))
      ) {
        const ledger = asRecord(
          ledgerId,
          "Ledger",
          "Agreed action reported",
          { amount: 10, targetId, actionId: action.id, day },
          this.repo.now(),
        );
        ledger.sharing = target.sharing;
        ledger.sourceIds = [source.id];
        records.push(ledger);
      }
      await this.repo.store.commit(records, [
        { from: action.id, to: targetId, type: "ABOUT" },
        { from: source.id, to: action.id, type: "SOURCE_OF" },
      ]);
      return action;
    });
  }
  async balance() {
    return (
      await this.repo.store.list({ kinds: ["Ledger"], limit: 10000 })
    ).reduce((sum, r) => sum + Number(r.data.amount ?? 0), 0);
  }
  async redeem(id: string) {
    return this.serial(async () => {
      const reward = await this.repo.store.get(id);
      if (!reward || reward.kind !== "Reward")
        throw new Error("Reward unavailable.");
      const price = Number(reward.data.cost);
      if (
        !Number.isInteger(price) ||
        price <= 0 ||
        price > (await this.balance())
      )
        throw new Error("Not enough points for this reward.");
      const ledger = asRecord(
        this.repo.ids.next(),
        "Ledger",
        `Chose reward: ${reward.text}`,
        { amount: -price, rewardId: id },
        this.repo.now(),
      );
      ledger.sharing = "local";
      await this.repo.store.commit(
        [ledger],
        [{ from: ledger.id, to: id, type: "ABOUT" }],
      );
    });
  }
  async undoAction(id: string) {
    return this.serial(async () => {
      const action = await this.repo.store.get(id);
      if (!action || action.kind !== "Action")
        throw new Error("Action unavailable.");
      const entries = await this.repo.store.list({
        kinds: ["Ledger"],
        limit: 10000,
      });
      const award = entries.find((r) => r.data.actionId === id);
      await this.repo.store.commit([
        {
          ...action,
          current: false,
          data: { ...action.data, state: "corrected" },
        },
        ...(award ? [{ ...award, current: false }] : []),
      ]);
    });
  }
  async traverse(root: string, depth: number, seen: Set<string>) {
    const start = await this.repo.store.get(root);
    if (!start || !(await this.repo.isShareable(start)))
      throw new Error("Root is unavailable for shared retrieval.");
    const records = new Map([[root, start]]);
    let frontier = [root];
    for (let hop = 0; hop < Math.min(3, Math.max(1, depth)); hop++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const r of (
          await this.repo.searchApproved({
            relatedTo: id,
            kinds: [...recordKinds].filter(
              (k) => !["Settings", "AgentRun", "Attachment"].includes(k),
            ),
            limit: 30,
          })
        ).records) {
          if (records.size >= 60) break;
          if (!records.has(r.id)) {
            records.set(r.id, r);
            next.push(r.id);
          }
        }
      }
      frontier = next;
    }
    records.forEach((r) => seen.add(r.id));
    return {
      records: [...records.values()],
      edges: await this.repo.store.connections([...records.keys()]),
      coverage:
        "At most 60 permitted nodes and 3 hops. Use searchMemory with relatedTo and pagination for additional neighbors.",
    };
  }
}

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function periodRange(
  mode: "week" | "month",
  offset = 0,
  now = new Date(),
) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (mode === "week") {
    from.setDate(from.getDate() - ((from.getDay() + 6) % 7) + offset * 7);
  } else {
    from.setDate(1);
    from.setMonth(from.getMonth() + offset);
  }
  const to = new Date(from);
  if (mode === "week") to.setDate(to.getDate() + 7);
  else to.setMonth(to.getMonth() + 1);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    label:
      mode === "month"
        ? from.toLocaleDateString(undefined, { month: "long", year: "numeric" })
        : `${from.toLocaleDateString()} – ${new Date(to.getTime() - 1).toLocaleDateString()}`,
  };
}
