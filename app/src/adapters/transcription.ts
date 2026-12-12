// A separate, explicitly approved upload. The agent never uploads recordings itself.
export const SPEECH_MODEL = "microsoft/mai-transcribe-2.5";
export interface Transcript {
  text: string;
  model: string;
  requestId: string;
  cost: number | null;
}
export async function transcribeWav(
  key: string,
  data: string,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<Transcript> {
  if (!key)
    throw new Error(
      "Add your OpenRouter key in Settings. Your recording is saved.",
    );
  if (!data || data.length > 12 * 1024 * 1024)
    throw new Error("Record a shorter clip (up to two minutes).");
  const response = await transport(
    "https://openrouter.ai/api/v1/audio/transcriptions",
    {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Title": "BeMe",
      },
      body: JSON.stringify({
        model: SPEECH_MODEL,
        input_audio: { data, format: "wav" },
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
    throw new Error(
      response.status === 402
        ? "OpenRouter needs at least $0.50 in credit for speech. Recording saved in History."
        : response.status === 401
          ? "Check your OpenRouter key in Settings. Your recording is saved."
          : response.status === 429
            ? "OpenRouter is rate limited. Your recording is saved; try again later."
            : "Audio transcription is unavailable with this model or privacy route. Your recording is saved. Retry from History.",
    );
  const body = await response.json();
  if (body.error || (body.status && body.status !== "completed"))
    throw new Error("Transcription did not finish. Your recording is saved.");
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.includes("[NO_SPEECH]"))
    throw new Error(
      "No clear speech was found. You can listen to the saved recording or try again.",
    );
  if (text.length > 16000)
    throw new Error(
      "Transcript is too long for one entry. Your recording is saved.",
    );
  return {
    text,
    model: SPEECH_MODEL,
    requestId: String(body.id ?? ""),
    cost: typeof body.usage?.cost === "number" ? body.usage.cost : null,
  };
}
