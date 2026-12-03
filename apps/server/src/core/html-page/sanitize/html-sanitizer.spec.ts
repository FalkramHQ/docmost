import { extractText, extractTitle, sanitizeHtml } from './html-sanitizer';

const doc = (head: string, body: string) =>
  `<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`;

describe('sanitizeHtml', () => {
  describe('strips executable and unsafe content', () => {
    it.each([
      ['script tag', doc('<script>alert(1)</script>', '<p>x</p>'), /<script/i],
      ['inline handler', doc('', '<img src="https://a.test/x.png" onerror="alert(1)">'), /onerror/i],
      ['body handler', '<html><body onload="alert(1)"><p>x</p></body></html>', /onload/i],
      ['javascript: link', doc('', '<a href="javascript:alert(1)">x</a>'), /javascript:/i],
      ['vbscript: link', doc('', '<a href="vbscript:msgbox(1)">x</a>'), /vbscript:/i],
      ['iframe', doc('', '<iframe src="https://evil.test"></iframe>'), /<iframe/i],
      ['object', doc('', '<object data="https://evil.test/x.swf"></object>'), /<object/i],
      ['embed', doc('', '<embed src="https://evil.test/x.swf">'), /<embed/i],
      ['form', doc('', '<form action="https://evil.test"><input name="p"><button>Go</button></form>'), /<form|<input|<button/i],
      ['meta refresh', doc('<meta http-equiv="refresh" content="0;url=https://evil.test">', ''), /<meta/i],
      ['base', doc('<base href="https://evil.test/">', ''), /<base/i],
      ['svg script', doc('', '<svg><script>alert(1)</script></svg>'), /<script/i],
      ['svg foreignObject', doc('', '<svg><foreignObject><p>x</p></foreignObject></svg>'), /foreignObject/i],
      ['svg animate href', doc('', '<svg><a><animate attributeName="href" to="javascript:alert(1)"/><text y="10">x</text></a></svg>'), /<animate|javascript:/i],
      ['svg set', doc('', '<svg><set attributeName="onmouseover" to="alert(1)"/></svg>'), /<set/i],
      ['svg handler', doc('', '<svg onload="alert(1)"><circle r="5"/></svg>'), /onload/i],
      ['data: html link', doc('', '<a href="data:text/html,<script>alert(1)</script>">x</a>'), /data:text\/html/i],
      ['mXSS via noscript', doc('', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>'), /onerror/i],
    ])('%s', (_name, input, forbidden) => {
      expect(sanitizeHtml(input)).not.toMatch(forbidden);
    });
  });

  describe('keeps static HTML, CSS and SVG', () => {
    it('keeps <style> blocks and style attributes', () => {
      const out = sanitizeHtml(
        doc('<style>.a { color: red; }</style>', '<p class="a" style="margin: 4px">x</p>'),
      );
      expect(out).toContain('.a { color: red; }');
      expect(out).toContain('style="margin: 4px"');
      expect(out).toContain('class="a"');
    });

    it('keeps an https stylesheet link', () => {
      const out = sanitizeHtml(
        doc('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">', ''),
      );
      expect(out).toMatch(/<link[^>]+rel="stylesheet"[^>]+fonts\.googleapis\.com/);
    });

    it('keeps absolute-URL images and links', () => {
      const out = sanitizeHtml(
        doc('', '<img src="https://cdn.test/a.png" alt="a"><a href="https://docs.test/x">x</a>'),
      );
      expect(out).toContain('src="https://cdn.test/a.png"');
      expect(out).toContain('href="https://docs.test/x"');
    });

    it('keeps inline SVG shapes, gradients and text', () => {
      const svg =
        '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>' +
        '<rect width="10" height="10" fill="url(#g)"/><text x="1" y="5">Hi</text></svg>';
      const out = sanitizeHtml(doc('', svg));
      expect(out).toContain('<linearGradient');
      expect(out).toContain('<rect');
      expect(out).toContain('fill="url(#g)"');
      expect(out).toContain('>Hi</text>');
    });

    it('keeps the title', () => {
      expect(sanitizeHtml(doc('<title>Notes</title>', ''))).toContain('<title>Notes</title>');
    });
  });

  describe('link tags', () => {
    it.each(['preload', 'prefetch', 'dns-prefetch', 'icon', 'manifest', 'import'])(
      'removes rel=%s',
      (rel) => {
        expect(sanitizeHtml(doc(`<link rel="${rel}" href="https://a.test/x">`, ''))).not.toMatch(/<link/i);
      },
    );

    it('removes a non-https stylesheet', () => {
      expect(sanitizeHtml(doc('<link rel="stylesheet" href="http://a.test/x.css">', ''))).not.toMatch(/<link/i);
      expect(sanitizeHtml(doc('<link rel="stylesheet" href="//a.test/x.css">', ''))).not.toMatch(/<link/i);
    });
  });

  describe('CSS', () => {
    it('removes @import and expression() from <style>', () => {
      const out = sanitizeHtml(
        doc('<style>@import url("https://evil.test/x.css"); p { width: expression(alert(1)); color: blue; }</style>', ''),
      );
      expect(out).not.toMatch(/@import/i);
      expect(out).not.toMatch(/expression\s*\(/i);
      expect(out).toContain('color: blue');
    });

    it('removes expression() from style attributes', () => {
      const out = sanitizeHtml(doc('', '<p style="width: expression(alert(1)); color: blue">x</p>'));
      expect(out).not.toMatch(/expression\s*\(/i);
      expect(out).toContain('color: blue');
    });
  });

  it('is idempotent', () => {
    const once = sanitizeHtml(
      doc('<title>T</title><style>p{color:red}</style><link rel="stylesheet" href="https://a.test/x.css">',
        '<p style="color:blue">Hello <b>there</b></p><svg><circle r="2"/></svg>'),
    );
    expect(sanitizeHtml(once)).toBe(once);
  });
});

describe('extractText', () => {
  it('returns visible body text only, whitespace collapsed', () => {
    const text = extractText(
      doc('<title>Ignored</title><style>.x{color:red}</style>',
        '<h1>Release   notes</h1>\n<style>p{}</style><p>Ship <b>it</b></p><svg><text>Chart</text></svg>'),
    );
    expect(text).toBe('Release notes Ship it Chart');
  });

  it('returns an empty string for an empty body', () => {
    expect(extractText(doc('', ''))).toBe('');
  });
});

describe('extractTitle', () => {
  it('returns the trimmed <title>', () => {
    expect(extractTitle(doc('<title>  Q3   plan </title>', ''))).toBe('Q3 plan');
  });

  it('returns null without a title', () => {
    expect(extractTitle(doc('', '<p>x</p>'))).toBeNull();
    expect(extractTitle(doc('<title>   </title>', ''))).toBeNull();
  });
});
