import assert from "node:assert/strict";
import { test } from "node:test";
import { deliverSpeech, voiceLevel } from "../src/domain/voice-input";
import { transcribeWav } from "../src/adapters/transcription";
import { Repository } from "../src/domain/repository";
import { asRecord } from "../src/domain/types";
import { loadVisualGraph, layoutGraph } from "../src/domain/visual-graph";
import { MemoryStore, ids, now } from "./support";

test("voice keeps original private audio, machine draft, and reviewed text distinct", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const audio = asRecord(
    "audio",
    "Attachment",
    "Voice.wav",
    { origin: "recording", transcriptDraft: "I ran for fifty minutes" },
    now(),
  );
  audio.sharing = "local";
  await store.commit([audio]);
  const message = await repo.captureVoice(
    "audio",
    "I ran for fifteen minutes",
    "approved",
  );
  assert.equal(message.data.inputMethod, "voice");
  assert.equal(
    (await store.get("audio"))!.data.transcriptDraft,
    "I ran for fifty minutes",
  );
  assert.equal(message.text, "I ran for fifteen minutes");
  assert.deepEqual(store.edges, [
    { from: "audio", to: message.id, type: "SOURCE_OF" },
  ]);
  assert.equal(await repo.isShareable(audio), false);
  assert.equal(await repo.isShareable(message), true);
  assert.equal(
    (await repo.searchApproved({})).records.some(
      (r) => r.kind === "Attachment",
    ),
    false,
  );
  const localMessage = await repo.captureVoice(
    "audio",
    "Private thoughts",
    "local",
  );
  assert.equal(await repo.isShareable(localMessage), false);
  await assert.rejects(repo.captureVoice("missing", "hello", "approved"));
});
test("transcription uses only the fixed MAI model, WAV, explicit privacy route, and never retries", async () => {
  let calls = 0;
  const transport: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://openrouter.ai/api/v1/audio/transcriptions");
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, "microsoft/mai-transcribe-2.5");
    assert.equal(body.input_audio.data, "UklGRg==");
    assert.equal(body.provider.allow_fallbacks, false);
    assert.equal(body.provider.zdr, true);
    assert.equal(body.input_audio.format, "wav");
    return new Response(
      JSON.stringify({
        text: " My own words. ",
      }),
    );
  };
  assert.equal(
    (
      await transcribeWav(
        "test-key",
        "UklGRg==",
        new AbortController().signal,
        transport,
      )
    ).text,
    "My own words.",
  );
  assert.equal(calls, 1);
  await assert.rejects(
    transcribeWav(
      "test-key",
      "UklGRg==",
      new AbortController().signal,
      async () => {
        calls++;
        return new Response("{}", { status: 429 });
      },
    ),
    /rate limited/,
  );
  assert.equal(calls, 2);
});
test("empty, silent and incomplete audio responses never create a transcript", async () => {
  for (const [status, text] of [
    ["completed", "[NO_SPEECH]"],
    ["completed", ""],
    ["incomplete", "I guess"],
  ]) {
    await assert.rejects(
      transcribeWav(
        "key",
        "abc",
        new AbortController().signal,
        async () =>
          new Response(
            JSON.stringify({
              status,
              text,
            }),
          ),
      ),
    );
  }
});
test("visual graph shows actual edges including local records and focuses sources of reflections", async () => {
  const store = new MemoryStore();
  const a = asRecord("a", "Message", "Private moment", { role: "user" }, now());
  a.sharing = "local";
  const b = asRecord(
    "b",
    "Reflection",
    "A possible pattern",
    { title: "Small steps" },
    now(),
  );
  const c = asRecord("c", "Claim", "An unrelated thought", {}, now());
  await store.commit([a, b, c], [{ from: "b", to: "a", type: "SUPPORTED_BY" }]);
  const graph = await loadVisualGraph(store, "reflections");
  assert.deepEqual(graph.records.map((r) => r.id).sort(), ["a", "b"]);
  assert.deepEqual(graph.edges, store.edges);
  const focused = await loadVisualGraph(store, "all", "", "a");
  assert.deepEqual(focused.records.map((r) => r.id).sort(), ["a", "b"]);
  const positions = layoutGraph(graph.records, graph.edges);
  assert.deepEqual(
    positions,
    layoutGraph([...graph.records].reverse(), graph.edges),
  );
  assert(positions.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test("voice levels respond to actual samples and never overflow", () => {
  assert.equal(voiceLevel(new Int16Array(8).buffer), 0);
  assert.equal(voiceLevel(new Int16Array([-32768]).buffer), 1);
  assert.ok(voiceLevel(new Int16Array([1024]).buffer) > 0);
});
test("only finished speech sends once, never after cancellation or silence", async () => {
  const ac = new AbortController(),
    sent: string[] = [];
  const deliver = async (t: string) => {
    sent.push(t);
  };
  await deliverSpeech(ac.signal, async () => " spoken ", deliver);
  await assert.rejects(deliverSpeech(ac.signal, async () => " ", deliver));
  await deliverSpeech(
    ac.signal,
    async () => {
      ac.abort();
      return "cancelled";
    },
    deliver,
  );
  await deliverSpeech(
    ac.signal,
    async () => {
      throw Error("unexpected upload");
    },
    deliver,
  );
  assert.deepEqual(sent, ["spoken"]);
});
test("automatic transcripts preserve private audio without claiming manual review", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const audio = asRecord(
    "audio",
    "Attachment",
    "voice.wav",
    { origin: "recording" },
    now(),
  );
  audio.sharing = "local";
  await store.commit([audio]);
  const msg = await repo.captureVoice(audio.id, "Hello", "approved", true);
  assert.equal(msg.data.automaticTranscript, true);
  assert.equal(msg.data.reviewedAt, undefined);
  assert.equal(await repo.isShareable(audio), false);
  assert.equal(await repo.isShareable(msg), true);
});
