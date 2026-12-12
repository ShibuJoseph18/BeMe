import { test } from "node:test";
import assert from "node:assert/strict";
import { verifiedCopy } from "../src/adapters/verified-copy";
test("the private WAV is never read while Android is copying it", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  const wav = new Uint8Array([82, 73, 70, 70]);
  const dest = {
    exists: false,
    size: 0,
    async bytes() {
      reads++;
      return wav;
    },
  };
  const task = verifiedCopy(
    {
      size: 4,
      async copy() {
        await gate;
        dest.exists = true;
        dest.size = 4;
      },
    },
    dest,
  );
  await Promise.resolve();
  assert.equal(reads, 0);
  release();
  assert.deepEqual(await task, wav);
  assert.equal(reads, 1);
});
test("failed, missing or truncated copies cannot be hashed or sent", async () => {
  for (const size of [0, 2, 4]) {
    let reads = 0;
    const dest = {
      exists: size > 0,
      size,
      async bytes() {
        reads++;
        return new Uint8Array(2);
      },
    };
    await assert.rejects(
      verifiedCopy({ size: 4, async copy() {} }, dest),
      /Nothing was sent/,
    );
    assert.equal(reads, size === 4 ? 1 : 0);
  }
  await assert.rejects(
    verifiedCopy(
      {
        size: 4,
        async copy() {
          throw Error("disk full");
        },
      },
      {
        exists: false,
        size: 0,
        async bytes() {
          throw Error("wrong read");
        },
      },
    ),
    /disk full/,
  );
});
