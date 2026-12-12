import { installMonth } from "../src/domain/install-month";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { GraphRecordStore } from "../src/domain/graph-store";
const root = resolve("..");
const folder = root + "/work/judge";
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
import { mkdirSync } from "node:fs";
try {
  await store.open();
  const report = await installMonth(store);
  const nodes = await store.list({
    namespace: "persona-shibu-month-v2:",
    limit: 500,
  });
  const edges = await store.connections(nodes.map((r) => r.id));
  assert.equal(edges.length, report.edges);
  console.log(
    "Persistent Relate graph",
    folder + "/graph",
    report.status,
    nodes.length,
    "nodes",
    edges.length,
    "edges",
  );
  const p = nodes.find(
    (r) =>
      r.kind === "Pattern" && r.data.title === "Dinner was one less decision",
  )!;
  console.log("Pattern:", p.text);
  const notes = await store.list({ relatedTo: p.id, kinds: ["Message"] });
  assert.equal(notes.length, 3);
  for (const r of notes) console.log(r.eventAt.slice(0, 10), r.text);
  console.log("Run again to verify persistence and duplicate protection.");
} finally {
  child.stdin.end();
  lines.close();
}
