import type { ApiMessage, ToolDefinition } from "../adapters/openrouter";
import type { Message } from "../domain/types";
export function estimateContext(
  messages: ApiMessage[],
  tools: ToolDefinition[],
) {
  // Conservative multilingual estimate; base64 media has provider-specific tokenization.
  const sized = messages.map((m) => ({
    ...m,
    reasoning_details: m.reasoning_details,
    content: Array.isArray(m.content)
      ? m.content.map((part) =>
          part.type === "text"
            ? part
            : { type: part.type, mediaTokenAllowance: "x".repeat(8192) },
        )
      : m.content,
  }));
  return (
    Math.ceil(
      (JSON.stringify(sized).length + JSON.stringify(tools).length) / 2,
    ) + 1024
  );
}
export function compactMessages(
  messages: ApiMessage[],
  summary: string,
  current?: Message,
): ApiMessage[] {
  const system = messages.filter((m) => m.role === "system");
  return [
    ...system,
    {
      role: "user",
      content: `Agent-authored working summary. Verify by retrieving original sources when needed:\n${summary}`,
    },
    ...(current
      ? [
          {
            role: "user" as const,
            content: JSON.stringify({
              id: current.id,
              text: current.text,
              recordedAt: current.recordedAt,
            }),
          },
        ]
      : []),
    {
      role: "user",
      content:
        "Continue the current task. Prior tool results are no longer in the working window; originals remain retrievable. Do not assume a missing source was deleted.",
    },
  ];
}
