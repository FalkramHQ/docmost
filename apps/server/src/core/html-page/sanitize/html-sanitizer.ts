// dompurify's CJS build exports the factory itself; without esModuleInterop a default import is undefined.
import * as createDOMPurify from 'dompurify';
// DOMPurify does not recognise happy-dom elements as HTML (it strips even <p>), so this module uses jsdom.
import { JSDOM } from 'jsdom';

// Search trigger caps text at the same length (20261110T200644-search-indexing.ts).
const MAX_TEXT_LENGTH = 1_000_000;

const FORBID_TAGS = [
  'script',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'select',
  'option',
  'textarea',
  'base',
  'meta',
  'foreignObject',
  'animate',
  'set',
  'animateMotion',
  'animateTransform',
  'portal',
];

// Elements whose text should not run into the next block's text.
const BLOCK_SELECTOR =
  'address, article, aside, blockquote, br, caption, dd, div, dl, dt, figcaption, figure, footer, ' +
  'h1, h2, h3, h4, h5, h6, header, hr, li, main, nav, ol, p, pre, section, table, td, th, tr, ul, text';

// A CSS identifier, including escapes browsers decode, so `@\69mport` is still caught as `@import`.
const CSS_IDENT = String.raw`(?:[\w-]|\\[0-9a-fA-F]{1,6}\s?|\\[^\r\n0-9a-fA-F])+`;
const CSS_AT_RULE = new RegExp(String.raw`@(${CSS_IDENT})([^;{}]*;?)`, 'g');
const CSS_FUNCTION = new RegExp(
  String.raw`(${CSS_IDENT})(?:\s|/\*[\s\S]*?\*/)*\(`,
  'g',
);

function decodeCssIdent(ident: string): string {
  return ident
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16) || 0xfffd),
    )
    .replace(/\\(.)/g, '$1')
    .toLowerCase();
}

export function stripDangerousCss(css: string): string {
  return css
    .replace(CSS_AT_RULE, (rule, name) =>
      decodeCssIdent(name) === 'import' ? '' : rule,
    )
    .replace(CSS_FUNCTION, (fn, name) =>
      decodeCssIdent(name) === 'expression' ? 'blocked(' : fn,
    );
}

const URL_ATTRS = ['href', 'src', 'xlink:href', 'poster', 'background', 'srcset'];
// Rule: external assets by absolute URL only. Relative URLs would resolve against the Docmost origin.
const ABSOLUTE_URL = /^(?:https?:\/\/|mailto:|tel:|#)/i;
const DATA_IMAGE = /^data:image\//i;

function isAllowedUrl(el: Element, attr: string, value: string): boolean {
  const url = value.trim();
  if (attr === 'srcset') {
    return url
      .split(',')
      .every((candidate) => ABSOLUTE_URL.test(candidate.trim().split(/\s+/)[0]));
  }
  if (DATA_IMAGE.test(url)) {
    return ['img', 'image'].includes(el.nodeName.toLowerCase());
  }
  return ABSOLUTE_URL.test(url);
}

function isAllowedStylesheetLink(el: Element): boolean {
  const rel = (el.getAttribute('rel') ?? '').trim().toLowerCase();
  const href = (el.getAttribute('href') ?? '').trim();
  return rel === 'stylesheet' && /^https:\/\//i.test(href);
}

// jsdom's defaults never run scripts or fetch resources, so parsing an upload can't make the server load URLs.
function withDom<T>(html: string, fn: (dom: JSDOM) => T): T {
  const dom = new JSDOM(html);
  try {
    return fn(dom);
  } finally {
    dom.window.close();
  }
}

/** Cleans an uploaded HTML document down to static HTML, CSS and SVG. */
export function sanitizeHtml(raw: string): string {
  return withDom('', (dom) => {
    const purify = createDOMPurify(dom.window as any);

    purify.addHook('uponSanitizeElement', (node, data) => {
      if (data.tagName === 'style' && node.textContent) {
        node.textContent = stripDangerousCss(node.textContent);
      }
    });
    purify.addHook('uponSanitizeAttribute', (_node, data) => {
      if (data.attrName === 'style') {
        data.attrValue = stripDangerousCss(data.attrValue);
      }
    });
    purify.addHook('afterSanitizeAttributes', (node) => {
      if (node.nodeName === 'LINK' && !isAllowedStylesheetLink(node)) {
        node.remove();
        return;
      }
      for (const attr of URL_ATTRS) {
        const value = node.getAttribute?.(attr);
        if (value != null && !isAllowedUrl(node, attr, value)) {
          node.removeAttribute(attr);
        }
      }
    });

    const clean = purify.sanitize(raw, {
      WHOLE_DOCUMENT: true,
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
      ADD_TAGS: ['link', 'style', 'title'],
      ADD_ATTR: ['rel', 'target'],
      FORBID_TAGS,
    });
    return `<!DOCTYPE html>\n${clean}`;
  });
}

/** Visible body text, for `pages.text_content` and search. */
export function extractText(html: string): string {
  return withDom(html, (dom) => {
    const body = dom.window.document.body;
    if (!body) return '';
    body
      .querySelectorAll('style, script, template, noscript, title')
      .forEach((el) => el.remove());
    body
      .querySelectorAll(BLOCK_SELECTOR)
      .forEach((el) => el.append(dom.window.document.createTextNode(' ')));
    return (body.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TEXT_LENGTH);
  });
}

/** The document's `<title>`, or null when it has none. */
export function extractTitle(html: string): string | null {
  return withDom(html, (dom) => {
    const title = dom.window.document.title?.replace(/\s+/g, ' ').trim();
    return title || null;
  });
}
