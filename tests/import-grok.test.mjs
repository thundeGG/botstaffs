import { test } from "node:test";
import assert from "node:assert/strict";
import { parseShelf, slugify, summaryEntry, bundleFiles, planImport } from "../scripts/import-grok.mjs";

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