import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import BotTabs from "../components/BotTabs";

const html = () =>
  renderToStaticMarkup(
    <BotTabs
      overview={<p>OVERVIEW_CONTENT</p>}
      fans={<p>FANS_CONTENT</p>}
      proposals={<p>PROPOSALS_CONTENT</p>}
    />,
  );

describe("BotTabs", () => {
  it("renders the overview panel only, so the other panels never mount or poll", () => {
    const out = html();
    expect(out).toContain("OVERVIEW_CONTENT");
    expect(out).not.toContain("FANS_CONTENT");
    expect(out).not.toContain("PROPOSALS_CONTENT");
  });

  it("wires tabs to one stable panel id with correct selected state", () => {
    const out = html();
    expect(out).toContain('role="tablist"');
    for (const id of ["overview", "fans", "proposals"]) {
      expect(out).toContain(`id="${id}"`);
      expect(out).toContain(`aria-controls="bot-tab-panel"`);
    }
    expect(out).toContain('id="bot-tab-panel"');
    expect(out).toContain('role="tabpanel"');
    expect(out).toContain('aria-labelledby="overview"');
    expect(out).toMatch(/id="overview"[^>]*aria-selected="true"/);
    expect(out).toMatch(/id="fans"[^>]*aria-selected="false"/);
    expect(out).toMatch(/id="overview"[^>]*tabindex="0"/);
    expect(out).toMatch(/id="fans"[^>]*tabindex="-1"/);
  });
});
