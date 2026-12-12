export function voiceLevel(data: ArrayBuffer) {
  const samples = new Int16Array(data);
  let sum = 0;
  for (let i = 0; i < samples.length; i += 4) sum += samples[i] ** 2;
  return Math.min(
    1,
    Math.sqrt(sum / Math.max(1, Math.ceil(samples.length / 4))) / 4500,
  );
}
export async function deliverSpeech(
  signal: AbortSignal,
  transcribe: () => Promise<string>,
  deliver: (text: string) => Promise<void>,
) {
  if (signal.aborted) return;
  const text = (await transcribe()).trim();
  if (signal.aborted) return;
  if (!text) throw new Error("No speech detected.");
  await deliver(text);
}
