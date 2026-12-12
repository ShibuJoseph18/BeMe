import { installMonth } from "../src/domain/install-month";
import { Repository } from "../src/domain/repository";
import { AgentRunner } from "../src/agent/runner";
import { randomUUID } from "node:crypto";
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

  const report = await installMonth(store);
  console.log("Verified", report);
  assert.equal((await installMonth(store)).status, "already_imported");
  const all = await store.list({
    namespace: "persona-shibu-month-v2:",
    limit: 500,
  });
  const edges = await store.connections(all.map((r) => r.id));
  assert.equal(edges.length, report.edges);
  assert.equal(all.filter((r) => r.kind === "Mood").length, 30);
  const repo = new Repository(store, { next: () => randomUUID() });
  const conversationId = "test";
  const message = await repo.capture(
    "What helped me study on late workdays? Give two dated examples and one exception from the last month.",
    "approved",
    [],
    { conversationId },
  );
  const provider = new OpenRouter(key, model, async (url, options) => {
    for (const delay of [0, 9000, 19000]) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const res = await fetch(url, options);
      if (res.status !== 429 || delay === 19000) return res;
      console.log("Temporary 429. Retrying test request.");
      await res.text();
    }
    throw Error("retry budget");
  });
  const result = await new AgentRunner(repo, provider).run({
    message,
    conversationId,
    model,
    signal: controller.signal,
    trigger: "message",
  });
  console.log(result.reply?.text);
  const sources = result.sources.filter((id) =>
    id.startsWith("persona-shibu-month-v2:"),
  );
  console.log("Linked sample references", sources.length);
  assert.ok(sources.length > 0);
  assert.match(result.reply?.text ?? "", /meal|dinner|prepared|food/i);
} catch (e) {
  const report = {
    model,
    at: new Date().toISOString(),
    error: e instanceof Error ? e.message : "Live checks failed",
  };
  writeFileSync(
    `${root}/work/month-error.json`,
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
