export const recordKinds = [
  "Message",
  "Claim",
  "Entity",
  "Attachment",
  "Reflection",
  "AgentRun",
  "Settings",
  "WorkingSummary",
  "VocabularyProposal",
  "EvidenceRequest",
  "Profile",
  "Conversation",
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
] as const;
export type Kind = (typeof recordKinds)[number];
export interface StoredRecord<T = Record<string, unknown>> {
  id: string;
  kind: Kind;
  recordedAt: string;
  eventAt: string;
  timezone: string;
  sharing: "approved" | "local";
  text: string;
  sourceIds: string[];
  current: boolean;
  data: T;
  synthetic?: boolean;
  datasetId?: string;
}
export interface MessageData extends Record<string, unknown> {
  role: "user" | "assistant";
  processing: "pending" | "completed" | "interrupted";
  attachmentIds: string[];
  runId?: string;
}
export type Message = StoredRecord<MessageData>;
export interface ClaimData extends Record<string, unknown> {
  category: "event" | "thought" | "emotion" | "intention" | "interpretation";
  epistemicStatus: "self_report" | "interpretation";
  quote: string;
  precision: "exact" | "approximate" | "day" | "unknown";
  originalTimeExpression: string;
  supersedes?: string;
}
export interface ReflectionData extends Record<string, unknown> {
  title: string;
  state: "ready" | "shown" | "opened" | "dismissed" | "superseded" | "expired";
  sourceRevision: string;
  expiresAt: string;
  fingerprint: string;
}
export type Reflection = StoredRecord<ReflectionData>;
export interface AttachmentData extends Record<string, unknown> {
  relativePath: string;
  mime: string;
  size: number;
  sha256: string;
  origin: "camera" | "import" | "recording";
  status: "stored" | "failed";
  duration?: number;
  transcriptDraft?: string;
  transcriptionModel?: string;
  transcribedAt?: string;
}
export interface Edge {
  from: string;
  to: string;
  type:
    | "SOURCE_OF"
    | "ABOUT"
    | "SUPERSEDES"
    | "EVIDENCE_FOR"
    | "SUPPORTED_BY"
    | "HAS_CONTEXT";
}
export interface Search {
  kinds?: Kind[];
  from?: string;
  to?: string;
  text?: string;
  offset?: number;
  limit?: number;
  current?: boolean;
  descending?: boolean;
  relatedTo?: string;
  conversationId?: string;
  namespace?: string;
}
export interface RecordStore {
  open(): Promise<void>;
  get(id: string): Promise<StoredRecord | undefined>;
  list(filter: Search): Promise<StoredRecord[]>;
  commit(records: StoredRecord[], edges?: Edge[]): Promise<void>;
  connections(ids: string[]): Promise<Edge[]>;
  revision(): Promise<string>;
  clear(): Promise<void>;
}
export interface Preferences extends Record<string, unknown> {
  modelA: string;
  modelB: string;
  selected: "A" | "B";
  approvedContext: boolean;
  reflections: boolean;
  reflectionDays: number;
  lessOftenUntil?: string;
  lastCheckedAt?: string;
  lastShownAt?: string;
  model?: string;
  contextTokens?: number;
  maxRunTokens?: number;
  maxRunSeconds?: number;
  pointsEnabled?: boolean;
  nudges?: boolean;
  nudgeHour?: number;
  quietStart?: number;
  quietEnd?: number;
  nudgeGoals?: boolean;
  nudgeHabits?: boolean;
  nudgeReviews?: boolean;
  snoozeUntil?: string;
}
export const selectedModel = (p: Preferences) =>
  p.model?.trim() || (p.selected === "B" ? p.modelB : p.modelA).trim();
export const defaults: Preferences = {
  modelA: "meta/muse-ember-1.1:free",
  modelB: "",
  selected: "A",
  approvedContext: false,
  reflections: false,
  reflectionDays: 7,
};
export const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const asRecord = <T>(
  id: string,
  kind: Kind,
  text: string,
  data: T,
  now = new Date().toISOString(),
): StoredRecord<T> => ({
  id,
  kind,
  text,
  data,
  recordedAt: now,
  eventAt: now,
  timezone: timezone(),
  sharing: "approved",
  sourceIds: [],
  current: true,
});
