import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { GraphRecordStore } from "../src/domain/graph-store";
import { Repository } from "../src/domain/repository";
import { ids, now } from "./support";
import fixture from "./fixtures/persona-history.json";
import {
  importHistory,
  type HistoryDataset,
} from "../src/domain/import-history";
import { Life } from "../src/domain/life";
const root = resolve("..");
test(
  "real Relate engine: schema, parameterized writes, pagination, edges and rollback",
  { skip: !existsSync(`${root}/.cache/relate-desktop/jna-5.19.1.jar`) },
  async () => {
    const folder = `${root}/work/graph-test-${Date.now()}`;
    mkdirSync(folder, { recursive: true });
    const child = spawn(
      "java",
      [
        "-Xmx256m",
        "-cp",
        `${root}/.cache/relate-desktop/*`,
        `${root}/tools/RelateTestServer.java`,
        `${folder}/store`,
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    const lines = createInterface({ input: child.stdout });
    const pending: {
      resolve: (s: string) => void;
      reject: (e: Error) => void;
    }[] = [];
    lines.on("line", (line) => {
      const item = pending.shift();
      const data = JSON.parse(line);
      if (data.error) item?.reject(new Error(data.error));
      else item?.resolve(data.result);
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("exit", (code) => {
      pending
        .splice(0)
        .forEach((p) =>
          p.reject(new Error(`Test engine exited (${code}): ${stderr}`)),
        );
    });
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
        await execute([{ cypher: "MATCH (n) DETACH DELETE n", params: {} }]);
      },
    });
    try {
      await store.open();
      const repo = new Repository(store, ids(), now),
        source = await repo.capture("I feel uncertain", "approved");
      const [claim] = await repo.applyClaims(
        [
          {
            sourceId: source.id,
            quote: "I feel uncertain",
            text: "Reported uncertainty",
            category: "emotion",
            epistemicStatus: "self_report",
            eventAt: null,
            precision: "unknown",
            originalTimeExpression: "",
          },
        ],
        new Set([source.id]),
      );
      assert.equal((await store.get(claim))!.data.precision, "unknown");
      assert.equal(
        (
          await store.list({ kinds: ["Message"], text: "UNCERTAIN", limit: 1 })
        )[0].id,
        source.id,
      );
      const result = JSON.parse(
        await execute([
          {
            cypher:
              "MATCH (s:BeMeRecord)-[:SOURCE_OF]->(c:BeMeRecord) RETURN s.id, c.id",
            params: {},
          },
        ]),
      );
      assert.deepEqual(result[0], [[source.id, claim]]);
      assert.deepEqual(await store.connections([source.id, claim]), [
        { from: source.id, to: claim, type: "SOURCE_OF" },
      ]);
      assert.deepEqual(await store.connections([source.id]), []);
      assert.deepEqual(
        (await store.list({ relatedTo: source.id, kinds: ["Claim"] })).map(
          (r) => r.id,
        ),
        [claim],
      );
      await assert.rejects(
        execute(
          [
            {
              cypher: "CREATE (n:BeMeRecord {id: $id})",
              params: { id: "rollback-marker" },
            },
            { cypher: "INVALID QUERY", params: {} },
          ],
          true,
        ),
      );
      assert.equal(await store.get("rollback-marker"), undefined);
      assert.notEqual(await store.revision(), "empty");
      await store.commit([
        {
          ...source,
          id: "diagnostic:isolated:sample",
          text: "Temporary diagnostic",
        },
      ]);
      assert.deepEqual(
        (await store.list({ namespace: "diagnostic:isolated:" })).map(
          (r) => r.id,
        ),
        ["diagnostic:isolated:sample"],
      );
      await assert.rejects(store.removeDiagnostics([source.id]));
      await store.removeDiagnostics(["diagnostic:isolated:sample"]);
      assert.equal(await store.get("diagnostic:isolated:sample"), undefined);
      const life = new Life(repo);
      const goal = await life.create(
        "Goal",
        "A small personal project",
        { why: "Because I enjoy it" },
        "approved",
      );
      const seen = new Set([source.id, goal.id]);
      const review = await life.propose(
        {
          kind: "Review",
          text: "A short reflection",
          sourceIds: [source.id],
          quote: "I feel uncertain",
          details: {
            epistemicStatus: "interpretation",
            period: "week",
            relatedIds: [goal.id],
          },
        },
        seen,
      );
      assert.equal((await store.get(review.id))!.kind, "Review");
      const traversal = await life.traverse(source.id, 2, seen);
      assert(traversal.records.some((r) => r.id === review.id));
      const conversation = await repo.capture(
        "Scoped message",
        "approved",
        [],
        { conversationId: "conversation-test" },
      );
      assert.deepEqual(
        (
          await store.list({
            kinds: ["Message"],
            conversationId: "conversation-test",
          })
        ).map((r) => r.id),
        [conversation.id],
      );
      const imported = await importHistory(store, fixture as HistoryDataset);
      assert.equal(imported.records, 445);
      assert.equal(imported.edges, 712);
      assert.equal(
        (await importHistory(store, fixture as HistoryDataset)).status,
        "already_imported",
      );
    } finally {
      child.stdin.end();
      lines.close();
      child.kill();
    }
  },
);
