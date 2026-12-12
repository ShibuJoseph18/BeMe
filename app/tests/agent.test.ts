import { asRecord } from "../src/domain/types";
import assert from "node:assert/strict";
import { test } from "node:test";
import { AgentRunner } from "../src/agent/runner";
import { Repository } from "../src/domain/repository";
import {
  OpenRouter,
  type ApiMessage,
  type InferenceProvider,
} from "../src/adapters/openrouter";
import { MemoryStore, ids, now } from "./support";
test("model directs retrieval; only approved records reach later requests", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  await repo.capture("secret private story", "local");
  const m = await repo.capture("What happened last week?", "approved");
  const requests: ApiMessage[][] = [];
  let i = 0;
  const provider: InferenceProvider = {
    complete: async (messages) => {
      requests.push(structuredClone(messages));
      i++;
      return {
        message:
          i === 1
            ? {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "tool1",
                    type: "function",
                    function: { name: "searchMemory", arguments: "{}" },
                  },
                ],
              }
            : {
                role: "assistant",
                content: "From what you shared, there is limited history.",
              },
        tokens: 100,
        cost: 0,
        requestId: "request",
      };
    },
  };
  const result = await new AgentRunner(repo, provider).run({
    message: m,
    trigger: "recall",
    model: "test",
    signal: new AbortController().signal,
  });
  assert.equal(requests.length, 2);
  assert.ok(!JSON.stringify(requests).includes("secret private story"));
  assert.ok(result.reply!.text.includes("limited history"));
  assert.equal((await store.get(m.id))!.data.processing, "completed");
});
test("API failure preserves source and marks the run interrupted", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("Original words", "approved");
  const provider: InferenceProvider = {
    complete: async () => {
      throw new Error("Network unavailable");
    },
  };
  await assert.rejects(
    new AgentRunner(repo, provider).run({
      message: m,
      trigger: "message",
      model: "test",
      signal: new AbortController().signal,
    }),
  );
  assert.equal((await store.get(m.id))!.text, "Original words");
  assert.equal((await store.get(m.id))!.data.processing, "interrupted");
  assert.equal(
    (await store.list({ kinds: ["AgentRun"] }))[0].data.status,
    "interrupted",
  );
});
test("local-only message never reaches inference", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    m = await repo.capture("private", "local");
  let called = false;
  const provider: InferenceProvider = {
    complete: async () => {
      called = true;
      throw new Error("Should not call");
    },
  };
  await assert.rejects(
    new AgentRunner(repo, provider).run({
      message: m,
      trigger: "message",
      model: "test",
      signal: new AbortController().signal,
    }),
  );
  assert.equal(called, false);
});
test("OpenRouter requests exact model, no fallback, strict routing and never retries a 429", async () => {
  let calls = 0;
  const transport = (async (_url, options) => {
    calls++;
    const body = JSON.parse(options!.body as string);
    assert.equal(body.model, "meta/muse-ember-1.1:free");
    assert.deepEqual(body.provider, {
      data_collection: "deny",
      zdr: true,
      require_parameters: true,
      allow_fallbacks: false,
    });
    return new Response("{}", { status: 429 });
  }) as typeof fetch;
  await assert.rejects(
    new OpenRouter("test-key", "meta/muse-ember-1.1:free", transport).complete(
      [{ role: "user", content: "synthetic" }],
      [],
      new AbortController().signal,
    ),
    /rate limit/,
  );
  assert.equal(calls, 1);
});
test("a reflection run can return no finding without adding a chat message", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const provider: InferenceProvider = {
    complete: async () => ({
      message: { role: "assistant", content: "" },
      tokens: 30,
      cost: 0,
      requestId: "r",
    }),
  };
  const result = await new AgentRunner(repo, provider).run({
    trigger: "reflection",
    model: "test",
    signal: new AbortController().signal,
  });
  assert.equal(result.reply, undefined);
  assert.equal(
    (await store.list({ kinds: ["Reflection", "Message"] })).length,
    0,
  );
});
test("empty ordinary responses do not silently mark a message completed", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now),
    message = await repo.capture("My original thought", "approved");
  const provider: InferenceProvider = {
    complete: async () => ({
      message: { role: "assistant", content: "" },
      tokens: 30,
      cost: 0,
      requestId: "r",
    }),
  };
  await assert.rejects(
    new AgentRunner(repo, provider).run({
      message,
      trigger: "message",
      model: "test",
      signal: new AbortController().signal,
    }),
    /did not return/,
  );
  assert.equal((await store.get(message.id))!.data.processing, "interrupted");
});

test("voice transcript reaches chat and search without exposing the private audio ID", async () => {
  const store = new MemoryStore(),
    repo = new Repository(store, ids(), now);
  const audio = asRecord(
    "private-voice-id",
    "Attachment",
    "private.wav",
    { origin: "recording" },
    now(),
  );
  audio.sharing = "local";
  await store.commit([audio]);
  const m = await repo.captureVoice(
    audio.id,
    "Hello, how are you?",
    "approved",
    true,
  );
  const requests: ApiMessage[][] = [];
  let i = 0;
  const provider: InferenceProvider = {
    complete: async (messages) => {
      requests.push(structuredClone(messages));
      i++;
      return {
        message:
          i === 1
            ? {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "tool1",
                    type: "function",
                    function: { name: "searchMemory", arguments: "{}" },
                  },
                ],
              }
            : {
                role: "assistant",
                content: "From what you shared, there is limited history.",
              },
        tokens: 100,
        cost: 0,
        requestId: "request",
      };
    },
  };
  const result = await new AgentRunner(repo, provider).run({
    message: m,
    trigger: "recall",
    model: "test",
    signal: new AbortController().signal,
  });
  assert.equal(requests.length, 2);
  assert.ok(JSON.stringify(requests[0]).includes(m.text));
  assert.ok(
    JSON.stringify(requests[1].filter((r) => r.role === "tool")).includes(
      m.text,
    ),
  );
  assert.ok(!JSON.stringify(requests).includes(audio.id));
  assert.deepEqual((await store.get(m.id))?.data.attachmentIds, [audio.id]);
  assert.ok(result.reply!.text.includes("limited history"));
  assert.equal((await store.get(m.id))!.data.processing, "completed");
});
