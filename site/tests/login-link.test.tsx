import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LoginLink from "../components/LoginLink";

describe("LoginLink", () => {
  it("renders the plain login path before hydration", () => {
    const html = renderToStaticMarkup(<LoginLink className="x">登录</LoginLink>);
    expect(html).toContain('href="/api/auth/login"');
    expect(html).toContain(">登录</a>");
    expect(html).not.toContain("next=");
  });
});
