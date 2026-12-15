import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bundleFiles,
  parseShelf,
  planImport,
  selectFromShelf,
  slugify,
  summaryEntry,
} from "../scripts/import-grok.mjs";

const FIXTURE = `
<li class="shelf-item"><div><h2><a href="/templates/abc/">Presentation Designer</a></h2>
<span class="shelf-by">by <a href="/?by=spacex">SpaceX</a> <a class="official-chip" href="/official/">Official xAI</a></span>
<p class="shelf-desc">Build on-brand decks &amp; more.</p>
<a href="https://x.ai/bot/s2cfcbb8a38b8e22b7d18">Open</a></div></li>
<li class="shelf-item"><div><h2><a href="/templates/def/">Community Bot</a></h2>
<span class="shelf-by">by <a href="/?by=x">Someone</a></span>
<p class="shelf-desc">Not official.</p></div></li>`;

test("parseShelf extracts official bots with author/desc/share link", () => {
  const bots = parseShelf(FIXTURE);
  assert.equal(bots.length, 2);
  assert.equal(bots[0].name, "Presentation Designer");
  assert.equal(bots[0].author, "SpaceX");
  assert.equal(bots[0].descriptionEn, "Build on-brand decks & more.");
  assert.equal(bots[0].shareUrl, "https://x.ai/bot/s2cfcbb8a38b8e22b7d18");
  assert.equal(bots[0].official, true);
  assert.equal(bots[1].official, false);
});

test("slugify and summaryEntry produce valid catalog shapes", () => {
  assert.equal(slugify("Travel Coordinator"), "grok-travel-coordinator");
  const e = summaryEntry(parseShelf(FIXTURE)[0]);
  assert.equal(e.slug, "grok-presentation-designer");
  assert.match(e.personaKind, /summary/);
  assert.match(e.persona, /without explicit approval/);
});

test("bundleFiles emits a valid manifest and attributed persona", () => {
  const e = summaryEntry(parseShelf(FIXTURE)[0]);
  const { manifest, persona } = bundleFiles(e);
  for (const k of ["slug", "name", "version", "category", "hosts"]) assert.ok(manifest[k]);
  assert.ok(manifest.description.zh && manifest.description.en);
  assert.deepEqual(manifest.hosts, ["openbot", "dsh", "orca", "generic"]);
  assert.match(persona, /移植自 Grok 官方 Bot/);
  assert.match(persona, /x\.ai\/bot\/s2cfcbb8a38b8e22b7d18/);
  assert.match(persona, /^---\nname: grok-presentation-designer/);
});

test("planImport skips taken slugs and dedupes within a batch", () => {
  const a = { slug: "x" }, b = { slug: "y" };
  assert.deepEqual(planImport([a, b, a], ["y"]), [a]);
  assert.deepEqual(planImport([a], ["x"]), []);
});
test("selectFromShelf filters by author, caps the batch and honors --allow-summary", () => {
  const bots = [
    { name: "Inbox Manager", author: "SpaceX", descriptionEn: "d1", shareUrl: "u1", official: true },
    { name: "Presentation Designer", author: "SpaceX", descriptionEn: "d2", shareUrl: "u2", official: true },
    { name: "Hobby Bot", author: "Someone", descriptionEn: "d3", shareUrl: "u3", official: true },
  ];
  const catalog = [{ name: "Presentation Designer", slug: "grok-presentation-designer" }];

  const official = selectFromShelf({ bots, catalog, limit: 10, allowSummary: true, author: "SpaceX" });
  assert.deepEqual(official.pool.map((b) => b.name), ["Inbox Manager", "Presentation Designer"]);
  assert.deepEqual(official.entries.map((e) => e.slug), [
    "grok-inbox-manager",
    "grok-presentation-designer",
  ]);
  // 目录里的条目优先于摘要版。
  assert.equal(official.entries[1].personaKind, undefined);
  assert.deepEqual(official.missing, ["Inbox Manager"]);

  // 不给 --allow-summary 就只出精选目录里的条目。
  const curatedOnly = selectFromShelf({ bots, catalog, limit: 10, author: "SpaceX" });
  assert.deepEqual(curatedOnly.entries.map((e) => e.slug), ["grok-presentation-designer"]);

  // --limit 在作者过滤之后生效。
  const capped = selectFromShelf({ bots, catalog, limit: 1, allowSummary: true, author: "SpaceX" });
  assert.deepEqual(capped.entries.map((e) => e.slug), ["grok-inbox-manager"]);

  // 不按作者过滤时社区条目也在池子里。
  const all = selectFromShelf({ bots, catalog, limit: 10, allowSummary: true });
  assert.equal(all.pool.length, 3);
  assert.equal(all.entries.length, 3);
});
