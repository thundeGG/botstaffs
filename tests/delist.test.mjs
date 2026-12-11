import { test } from "node:test";
import assert from "node:assert/strict";
import { removeFromIndex } from "../scripts/delist-bot.mjs";

test("removeFromIndex drops only the target slug", () => {
  const bots = [{ slug: "a" }, { slug: "b" }, { slug: "c" }];
  assert.deepEqual(removeFromIndex(bots, "b"), [{ slug: "a" }, { slug: "c" }]);
  assert.deepEqual(removeFromIndex(bots, "zzz"), bots);
  assert.deepEqual(removeFromIndex([], "a"), []);
});