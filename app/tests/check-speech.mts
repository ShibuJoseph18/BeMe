import { asRecord } from "../src/domain/types";
import { transcribeWav } from "../src/adapters/transcription";
import { AgentRunner } from "../src/agent/runner";
import { Repository } from "../src/domain/repository";
import { deliverSpeech } from "../src/domain/voice-input";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { GraphRecordStore } from "../src/domain/graph-store";
import { DiagnosticStore, testLiveAgent } from "../src/domain/diagnostics";
import { OpenRouter } from "../src/adapters/openrouter";
const root = resolve(".."),
  key = process.env.BEME_TEST_OPENROUTER_KEY;
if (!key)
  throw new Error(
    "Set the temporary test key in the process environment. Never write it to the repository.",
  );
const folder = `${root}/work/live-agent-${Date.now()}`;
mkdirSync(folder, { recursive: true });
const child = spawn(
  "java",
  [
    "-Xmx256m",
    "-cp",
    `${root}/.cache/relate-desktop/*`,
    `${root}/tools/RelateTestServer.java`,
    `${folder}/graph`,
  ],
  { stdio: ["pipe", "pipe", "pipe"] },
);
const lines = createInterface({ input: child.stdout });
const pending: { resolve: (s: string) => void; reject: (e: Error) => void }[] =
  [];
lines.on("line", (line) => {
  const item = pending.shift();
  const data = JSON.parse(line);
  if (data.error) item?.reject(new Error(data.error));
  else item?.resolve(data.result);
});
child.on("exit", (code) =>
  pending
    .splice(0)
    .forEach((p) => p.reject(new Error(`Test engine exited (${code})`))),
);
child.stderr.on("data", () => {});
const execute = (
  queries: { cypher: string; params: Record<string, unknown> }[],
  transaction = false,
): Promise<string> =>
  new Promise((resolve, reject) => {
    pending.push({ resolve, reject });
    child.stdin.write(JSON.stringify({ queries, transaction }) + "\n");
  });
const store = new GraphRecordStore({
  open: async () => {},
  execute,
  clear: async () => {
    throw new Error("Global clear is disabled in live checks.");
  },
});
const controller = new AbortController(),
  timer = setTimeout(() => controller.abort(), 600000);
const model = process.env.BEME_TEST_MODEL ?? "meta/muse-ember-1.1:free";
try {
  await store.open();
  const scoped = new DiagnosticStore(
    store,
    `diagnostic:live-${Date.now()}:`,
    (ids) => store.removeDiagnostics(ids),
  );

  let i = 0;
  const repo = new Repository(scoped, { next: () => "voice-" + ++i });
  const signal = controller.signal;
  const speech = await transcribeWav(
    key,
    readFileSync(root + "/work/test-voice.wav").toString("base64"),
    signal,
  );
  console.log("STT", speech.model, speech.text);
  assert.match(speech.text, /painting/i);
  const audio = asRecord("wav", "Attachment", "Test.wav", {
    origin: "recording",
    transcriptDraft: speech.text,
    transcriptionModel: speech.model,
  });
  audio.sharing = "local";
  await scoped.commit([audio]);
  const runner = new AgentRunner(
    repo,
    new OpenRouter(key, model, async (url, options) => {
      const r = await fetch(url, options);
      if (r.status === 429)
        console.log(
          "Rate limit",
          r.headers.get("retry-after"),
          (await r.clone().json()).error?.message?.replace(
            /sk-or-[a-zA-Z0-9-]+/g,
            "[redacted]",
          ),
        );
      return r;
    }),
  );
  await deliverSpeech(
    signal,
    async () => speech.text,
    async (text) => {
      const message = await repo.captureVoice(audio.id, text, "approved", true);
      message.data.conversationId = "first";
      await scoped.commit([message]);
      const result = await runner.run({
        message,
        model,
        conversationId: "first",
        trigger: "message",
        signal,
      });
      console.log("Main agent", model, result.reply?.text);
      assert.ok(result.reply);
      const facts = await scoped.list({
        kinds: ["Mood", "Claim", "Action"],
        limit: 30,
      });
      console.log(
        "Sourced records",
        facts.map((r) => [r.kind, r.text]),
      );
      assert.ok(facts.some((r) => r.sourceIds.includes(message.id)));
      assert.equal(await repo.isShareable(audio), false);
    },
  );
  const recall = await repo.capture(
    "What did I finish and how did I feel? Search my saved history.",
    "approved",
    [],
    { conversationId: "another" },
  );
  const answer = await runner.run({
    message: recall,
    model,
    conversationId: "another",
    trigger: "message",
    signal,
  });
  console.log("New conversation", answer.reply?.text);
  assert.match(answer.reply?.text ?? "", /paint/i);
  assert.match(answer.reply?.text ?? "", /proud|pride/i);
  await scoped.clear();
  console.log(
    "Temporary records left",
    (await scoped.list({ current: false, limit: 100 })).length,
  );
} catch (e) {
  const report = {
    model,
    at: new Date().toISOString(),
    error: e instanceof Error ? e.message : "Live checks failed",
  };
  writeFileSync(
    `${root}/work/voice-live-error.json`,
    JSON.stringify(report, null, 2),
  );
  process.stdout.write(JSON.stringify(report) + "\n");
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  child.stdin.end();
  lines.close();
  child.kill();
}
