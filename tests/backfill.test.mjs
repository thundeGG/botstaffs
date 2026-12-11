import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeEntities, needsZh, backfillManifest } from "../scripts/backfill-descriptions.mjs";
import { summaryEntry, parseShelf } from "../scripts/import-grok.mjs";

test("decodeEntities handles named and numeric entities", () => {
  assert.equal(decodeEntities("what&#x27;s new &amp; fine &#39;x&#39;"), "what's new & fine 'x'");
});

test("needsZh flags missing, empty and english-placeholder zh", () => {
  assert.equal(needsZh(undefined), true);
  assert.equal(needsZh({ zh: "", en: "x" }), true);
  assert.equal(needsZh({ zh: "same", en: "same" }), true);
  assert.equal(needsZh({ zh: "中文", en: "en" }), false);
});

test("backfillManifest fills zh from dict and cleans entities", () => {
  const m = {
    slug: "grok-chief-of-staff",
    description: { zh: "Your always-on assistant. &#x27;hi&#x27;", en: "Your always-on assistant. 'hi'" },
  };
  m.description.zh = m.description.en;
  const changed = backfillManifest(m, { "grok-chief-of-staff": "你的全天候幕僚。" });
  assert.ok(changed.includes("zh"));
  assert.equal(m.description.zh, "你的全天候幕僚。");
  const dual = { slug: "x", description: { zh: "中文", en: "en" } };
  assert.deepEqual(backfillManifest(dual, {}), []);
  const gap = { slug: "unknown", description: { zh: "en text", en: "en text" } };
  assert.deepEqual(backfillManifest(gap, {}), ["MISSING-ZH"]);
});

test("summaryEntry picks curated zh from the dictionary", () => {
  const shelf = parseShelf(
    `<li class="shelf-item"><h2><a href="/templates/x/">Chief of Staff</a></h2><span class="shelf-by">by <a href="/a">SpaceX</a></span><p class="shelf-desc">desc</p><a href="https://x.ai/bot/s1">o</a></li>`,
  );
  const e = summaryEntry(shelf[0]);
  assert.equal(e.descriptionZh, "你的全天候幕僚：扫 Slack、邮件、日历与会议笔记，给出简明汇报——有什么新事、哪些对应你的优先项，每条带来源、为何重要、该做什么。");
});