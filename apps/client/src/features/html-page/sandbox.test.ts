import { describe, expect, it } from "vitest";
import { HTML_PAGE_SANDBOX, withLinkTarget } from "./sandbox";

describe("HTML_PAGE_SANDBOX", () => {
  it("never combines allow-scripts with allow-same-origin", () => {
    const flags = HTML_PAGE_SANDBOX.split(/\s+/);
    expect(
      flags.includes("allow-scripts") && flags.includes("allow-same-origin"),
    ).toBe(false);
  });

  it("does not allow scripts, forms or top navigation", () => {
    const flags = HTML_PAGE_SANDBOX.split(/\s+/);
    expect(flags).not.toContain("allow-scripts");
    expect(flags).not.toContain("allow-forms");
    expect(flags).not.toContain("allow-top-navigation");
  });
});

describe("withLinkTarget", () => {
  it("adds a base target right after <head>", () => {
    expect(
      withLinkTarget('<html><head lang="en"><title>T</title></head></html>'),
    ).toBe('<html><head lang="en"><base target="_blank"><title>T</title></head></html>');
  });

  it("prefixes documents without a head", () => {
    expect(withLinkTarget("<p>x</p>")).toBe('<base target="_blank"><p>x</p>');
  });
});
