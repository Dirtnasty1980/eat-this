import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

const cssPath = fileURLToPath(new URL('./AboutPage.module.css', import.meta.url));
const source = readFileSync(cssPath, 'utf8');
const root = postcss.parse(source, { from: cssPath });

describe('AboutPage styles', () => {
  /** An empty selector slot is what a bad edit leaves behind. */
  it('leaves no dangling selector fragments', () => {
    const dangling: string[] = [];
    root.walkRules((rule) => {
      if (rule.selectors.some((selector) => selector.trim() === '')) dangling.push(rule.selector);
      // `.a, .a { }` is valid CSS and renders fine — it is also the exact
      // fingerprint of a half-deleted selector list.
      const unique = new Set(rule.selectors.map((s) => s.trim()));
      if (unique.size !== rule.selectors.length) dangling.push(rule.selector);
    });
    expect(dangling).toEqual([]);
  });
});
