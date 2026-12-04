// allow-same-origin lets the parent measure the frame height. It is safe only because allow-scripts is absent:
// if scripts are ever allowed, drop allow-same-origin in the same change and send the height with postMessage.
export const HTML_PAGE_SANDBOX =
  "allow-same-origin allow-popups allow-popups-to-escape-sandbox";

const BASE_TAG = '<base target="_blank">';

/** Makes every link in the document open in a new tab (uploaded <base> tags are stripped by the server). */
export function withLinkTarget(html: string): string {
  return /<head[^>]*>/i.test(html)
    ? html.replace(/<head[^>]*>/i, (head) => head + BASE_TAG)
    : BASE_TAG + html;
}
