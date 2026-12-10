import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import SiteFooter from "../components/SiteFooter";

describe("SiteFooter", () => {
  it("shows the ICP number linking to MIIT and the Revis friend link", () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    expect(html).toContain("皖ICP备2026042048号");
    expect(html).toContain("https://beian.miit.gov.cn/");
    expect(html).toContain("https://revis.cn:8443/");
    expect(html).toContain("Revis 官网");
  });
});