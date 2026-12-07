import { useEffect } from "react";
import { atom, useSetAtom } from "jotai";

/** Stored HTML of the HTML page shown on a share or public-space page; empty for other pages. */
export const publicHtmlAtom = atom("");

/** Share and public-space pages publish their HTML here so "Copy page" can copy it. */
export function usePublishPublicHtml(html: string | undefined) {
  const setHtml = useSetAtom(publicHtmlAtom);
  useEffect(() => {
    setHtml(html ?? "");
    return () => {
      setHtml("");
    };
  }, [html, setHtml]);
}

/** The document body without styles, for Markdown conversion. */
export function htmlPageBody(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.body.querySelectorAll("style, script, template").forEach((el) => el.remove());
  return doc.body.innerHTML;
}
