#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const indexPath = path.join(root, "bots", "index.json");
const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));

// Specific patterns run in order so a narrowly scoped role wins over assistant.
const rules = [
  ["coding", /engineer|developer|prototype|proto-bot|import-bot|tinkabot|figma-bro|personal-site-builder|lingxi/],
  ["sales", /account-manager|account-health|deal|crm|pipeline|prospect|outbound|sales|renewal|revenue|gtm|sell-bot|signal-prospector|customer-call-coach|call-follow-ups|partnerships-call-coach|ebr-value|account-research/],
  ["marketing", /paid-media|ad-spend|search-visibility|seo-aeo|social-media|newsletter|marketing-calendar|distro-bot|stalk-bot|wtd/],
  ["customer-support", /ticket|support|inbox|bug-reproduction|product-feedback|call-faq|product-support/],
  ["product", /feature-request|product-performance|playtest|startup-qa|beta-adoption|director-bot|projects-manager|luma-pages/],
  ["finance", /expense|invoice|subscription|deal-watcher|watch-subscription|haggle/],
  ["legal", /contract|questionnaire|vendor-portal/],
  ["hr", /hiring|talent|recruit|onboarding/],
  ["research", /competitive-intelligence|docs-auditor|nightly-audit|company-docs|cooper|compelling-events|apartment-scout|stills-clips/],
  ["operations", /operations|office-ops|enablement|fulfillment|event-|merch|order-concierge|daily-briefing|status-report|internal-communications|meeting-prep|meeting-recap|deck-updater|cloud-agent-orchestrator|calendar-coordinator|chief-of-staff|executive-assistant/],
  ["design", /design|deck|video-editor|paid-media-creative|presentation/],
  ["travel", /travel/],
];

function classify(bot) {
  const text = `${bot.slug} ${bot.name} ${bot.description?.en ?? ""}`.toLowerCase();
  for (const [category, pattern] of rules) if (pattern.test(text)) return category;
  return bot.category === "assistant" ? "assistant" : bot.category;
}

const counts = {};
for (const bot of index.bots) {
  const category = classify(bot);
  counts[category] = (counts[category] ?? 0) + 1;
  bot.category = category;
  const manifestPath = path.join(root, "bots", bot.slug, "bot.json");
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.category = category;
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}
fs.writeFileSync(indexPath, `${JSON.stringify(index, null, 2)}\n`);
console.log(JSON.stringify(counts, null, 2));
