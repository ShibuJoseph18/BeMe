import { z } from "zod";
export type ApiMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content:
    | string
    | null
    | {
        type: string;
        text?: string;
        image_url?: { url: string };
        input_audio?: { data: string; format: string };
        video_url?: { url: string };
        file?: { filename: string; file_data: string };
      }[];
  tool_call_id?: string;
  tool_calls?: ToolCall[];
  reasoning_details?: unknown[];
};
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}
export interface Completion {
  message: ApiMessage;
  tokens: number;
  cost: number | null;
  requestId: string;
  provider?: string;
}
export interface InferenceProvider {
  complete(
    messages: ApiMessage[],
    tools: ToolDefinition[],
    signal: AbortSignal,
  ): Promise<Completion>;
}
const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  context_length: z.number().optional(),
  supported_parameters: z.array(z.string()).default([]),
  architecture: z.object({ input_modalities: z.array(z.string()) }).optional(),
  pricing: z.object({ prompt: z.string(), completion: z.string() }),
});
export type ModelInfo = z.infer<typeof modelSchema>;
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
const apiError = (status: number) =>
  ({
    401: "OpenRouter rejected the key. Replace it in Settings.",
    402: "OpenRouter credits are insufficient. Your message is saved.",
    403: "This request or privacy route was not permitted. Check your OpenRouter settings.",
    404: "This model or an eligible privacy endpoint is unavailable.",
    429: "OpenRouter rate limit reached. Your message is saved; try again later.",
  })[status] ??
  "OpenRouter could not finish this request. Your message is saved.";
export async function discoverModels(
  signal?: AbortSignal,
): Promise<ModelInfo[]> {
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    signal,
  });
  if (!response.ok)
    throw new ApiError("Could not load the model catalogue.", response.status);
  const data = await response.json();
  return z.object({ data: z.array(modelSchema) }).parse(data).data;
}
export class OpenRouter implements InferenceProvider {
  constructor(
    private key: string,
    private model: string,
    private transport: typeof fetch = fetch,
  ) {}
  async complete(
    messages: ApiMessage[],
    tools: ToolDefinition[],
    signal: AbortSignal,
  ): Promise<Completion> {
    const response = await this.transport(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        signal,
        headers: {
          Authorization: `Bearer ${this.key}`,
          "Content-Type": "application/json",
          "X-Title": "BeMe",
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools,
          tool_choice: "auto",
          stream: false,
          max_tokens: 4096,
          provider: {
            data_collection: "deny",
            zdr: true,
            require_parameters: true,
            allow_fallbacks: false,
          },
        }),
      },
    );
    if (!response.ok)
      throw new ApiError(apiError(response.status), response.status);
    const data = await response.json();
    if (data.error || !data.choices?.[0]?.message)
      throw new ApiError(
        "The model returned an incomplete response. Your message is saved.",
      );
    const raw = data.choices[0].message;
    if (data.choices[0].finish_reason === "length")
      throw new ApiError(
        "The model reached its response limit. Your entry is saved; the response is incomplete.",
      );
    const message: ApiMessage = {
      role: "assistant",
      content: typeof raw.content === "string" ? raw.content : null,
    };
    if (raw.tool_calls)
      message.tool_calls = z
        .array(
          z.object({
            id: z.string(),
            type: z.literal("function"),
            function: z.object({ name: z.string(), arguments: z.string() }),
          }),
        )
        .parse(raw.tool_calls);
    if (raw.reasoning_details)
      message.reasoning_details = raw.reasoning_details; // preserve provider continuity, never persist private reasoning
    return {
      message,
      tokens: Number(
        data.usage?.total_tokens ??
          Math.ceil(JSON.stringify(messages).length / 3) + 2048,
      ),
      cost: typeof data.usage?.cost === "number" ? data.usage.cost : null,
      requestId: String(data.id ?? ""),
      provider: data.provider,
    };
  }
}
