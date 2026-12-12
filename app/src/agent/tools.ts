import { z } from "zod";
import { claimInput } from "../domain/repository";
import type { ToolDefinition } from "../adapters/openrouter";
import { lifeInput } from "../domain/life";
import { recordKinds } from "../domain/types";
export const searchInput = z.object({
  text: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  kinds: z.array(z.enum(recordKinds)).optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(40).default(20),
  descending: z.boolean().default(false),
  relatedTo: z.string().optional(),
});
export const patchInput = z.object({
  claims: z.array(claimInput).max(12).default([]),
  vocabularyProposal: z
    .object({
      name: z.string().max(80),
      definition: z.string().max(800),
      sourceIds: z.array(z.string()).min(1),
    })
    .optional(),
});
export const followupInput = z.object({
  kind: z.enum(["reflection", "evidence_request"]),
  title: z.string().max(100),
  text: z.string().max(1200),
  sourceIds: z.array(z.string()).min(1).max(20),
});
export const contextInput = z.object({
  summary: z.string().max(6000),
  sourceIds: z.array(z.string()).max(30),
  compact: z.boolean().default(false),
});
export const traversalInput = z.object({
  rootId: z.string(),
  depth: z.number().int().min(1).max(3).default(1),
});
export const evidenceInput = z.object({ id: z.string() });
const tool = (
  name: string,
  description: string,
  schema: z.ZodType,
): ToolDefinition => ({
  type: "function",
  function: {
    name,
    description,
    parameters: z.toJSONSchema(schema, { target: "draft-7" }),
  },
});
export const tools: ToolDefinition[] = [
  tool(
    "searchMemory",
    "Retrieve shared source history by text, event-time interval or kind. Follow nextOffset for complete coverage. Every record includes source references and time precision. No report is not a failed outcome.",
    searchInput,
  ),
  tool(
    "proposeMemoryPatch",
    "Save source-quoted self-reports or labelled interpretations; append corrections through supersedes. A vocabulary proposal is queued for developer review. Never infer an unseen event or present inferred emotion as reported.",
    patchInput,
  ),
  tool(
    "inspectAttachment",
    "Inspect only a separately approved attachment from this run. Unsupported modalities return stored/unprocessed; do not invent observations.",
    evidenceInput,
  ),
  tool(
    "updateWorkingSummary",
    "Replace derived working context with a compact source-linked summary. Does not rewrite original history.",
    contextInput,
  ),
  tool(
    "proposeFollowUp",
    "Optionally create a sourced reflection or evidence request. Not needed every turn. During an occasional check, producing no finding is valid. Notifications are not enabled by this tool.",
    followupInput,
  ),
  tool(
    "traverseGraph",
    "Follow actual relationships from a shared record, up to three hops. Returns nodes, directed typed edges and coverage. For broader work use paginated searchMemory. Covers goals, actions, moods, patterns, reviews and history.",
    traversalInput,
  ),
  tool(
    "organizeLife",
    "Save a source-quoted mood/energy observation or propose a profile update, goal, habit, action, next step, pattern, dated review or reminder. People confirm proposals before commitments or notifications. For patterns include counterexamples when found. Goal and habit changes may reference targetId. relatedIds connect existing retrieved records. Reported mood text needs no invented numeric score. Include period/from/to for reviews and a future at time for reminders. Cannot award points, change permissions or schedule OS notifications.",
    lifeInput,
  ),
];
