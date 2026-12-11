import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import AdminAccounts from "../components/AdminAccounts";
import AdminPublished from "../components/AdminPublished";

describe("admin console layout", () => {
  it("delist panel renders for the review console", () => {
    const html = renderToStaticMarkup(<AdminPublished />);
    expect(html).toContain("在架 Bot");
    const src = fs.readFileSync(
      path.resolve(__dirname, "../components/AdminPublished.tsx"),
      "utf8",
    );
    expect(src).toContain("下架");
    expect(src).toContain("window.confirm");
  });
  it("add-admin form lives in the accounts panel", () => {
    const html = renderToStaticMarkup(<AdminAccounts />);
    expect(html).toContain("添加管理员");
    expect(html).toContain("密码管理员");
  });
  it("review console wires delist but not the add-admin form; admin list wires both", () => {
    const root = path.resolve(__dirname, "..");
    const admin = fs.readFileSync(path.join(root, "app/admin/page.tsx"), "utf8");
    const users = fs.readFileSync(path.join(root, "app/admin/users/page.tsx"), "utf8");
    expect(admin).toContain("<AdminPublished />");
    expect(admin).not.toContain("AdminAccounts");
    expect(admin).toContain("/admin/users");
    expect(users).toContain("<AdminAccounts />");
    expect(users).toContain("<AdminUsers />");
  });
});