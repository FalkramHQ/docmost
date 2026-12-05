import { describe, expect, it } from "vitest";
import { HTML_PAGE_MAX_BYTES, htmlFileError } from "./html-page-service";

const file = (name: string, size: number) =>
  new File([new Uint8Array(size)], name, { type: "text/html" });

describe("htmlFileError", () => {
  it("accepts .html and .htm files up to 5 MB", () => {
    expect(htmlFileError(file("notes.html", 10))).toBeNull();
    expect(htmlFileError(file("NOTES.HTM", HTML_PAGE_MAX_BYTES))).toBeNull();
  });

  it("rejects other extensions", () => {
    expect(htmlFileError(file("notes.txt", 10))).toMatch(/\.html/);
    expect(htmlFileError(file("notes.html.zip", 10))).toMatch(/\.html/);
  });

  it("rejects files over 5 MB", () => {
    expect(htmlFileError(file("big.html", HTML_PAGE_MAX_BYTES + 1))).toMatch(/5 MB/);
  });
});
