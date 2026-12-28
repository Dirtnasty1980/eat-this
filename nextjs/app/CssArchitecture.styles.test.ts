import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss, { type Declaration, type Root, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';
import { auditCssModules, formatFinding } from '../scripts/lib/css-module-classes';

const appDir = fileURLToPath(new URL('./', import.meta.url));
const nextDir = resolve(appDir, '..');
const globalsPath = resolve(appDir, 'globals.css');
const burgerPath = resolve(appDir, 'components/BurgerDrawer.module.css');
const siteNavPath = resolve(appDir, 'components/SiteNav.module.css');
const siteNavComponentPath = resolve(appDir, 'components/SiteNav.tsx');
const siteFooterPath = resolve(appDir, 'components/SiteFooter.tsx');
const loginPath = resolve(appDir, 'components/LoginBoard.module.css');

function cssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

function sourceName(path: string) {
  return relative(nextDir, path).split(sep).join('/');
}

function normalizedSelector(rule: Rule) {
  return postcss.list
    .comma(rule.selector)
    .map((selector) => selector.trim().replaceAll(/\s+/g, ' '))
    .join(', ');
}

function atRuleContext(declaration: Declaration) {
  const context: string[] = [];
  for (
    let parent = declaration.parent?.parent;
    parent && parent.type !== 'root';
    parent = parent.parent
  ) {
    if (parent.type === 'atrule') context.unshift(`@${parent.name} ${parent.params}`.trim());
  }
  return context.join(' > ');
}

function declarationsFor(root: Root, selector: string) {
  const declarations = new Map<string, string[]>();
  root.walkRules((rule) => {
    if (
      !postcss.list
        .comma(rule.selector)
        .map((part) => part.trim())
        .includes(selector)
    )
      return;
    rule.walkDecls((declaration) => {
      const values = declarations.get(declaration.prop) ?? [];
      values.push(declaration.value);
      declarations.set(declaration.prop, values);
    });
  });
  return declarations;
}

describe('CSS architecture contracts', () => {
  /**
   * Ein CSS-Modul ist zur Laufzeit nur ein Objekt. Greift eine Komponente auf
   * einen Schlüssel zu, den das Stylesheet nicht exportiert, kommt `undefined`
   * zurück, und React lässt `className={undefined}` stumm ganz weg. Kein
   * Fehler, keine Warnung, nur ein Element ohne Stil.
   *
   * Das trifft vor allem Seiten, die ein fremdes Modul mitlesen (/deck liest
   * Profile.module.css). Deshalb steht der Abgleich hier und nicht nur als
   * Skript (`npm run audit:css-modules`).
   */
  it('leaves no CSS-module class referenced that the stylesheet does not export', () => {
    const dead = auditCssModules(nextDir)
      .filter((finding) => finding.kind === 'missing')
      .map(formatFinding);
    expect(dead).toEqual([]);
  });

  it('allows !important only for the documented reduced-motion override', () => {
    const important: string[] = [];

    for (const path of cssFiles(appDir)) {
      const root = postcss.parse(readFileSync(path, 'utf8'), { from: path });
      root.walkDecls((declaration) => {
        if (!declaration.important || declaration.parent?.type !== 'rule') return;
        important.push(
          [
            sourceName(path),
            atRuleContext(declaration),
            normalizedSelector(declaration.parent),
            `${declaration.prop}: ${declaration.value}`,
          ].join(' | ')
        );
      });
    }

    expect(important.sort()).toEqual(
      [
        'app/globals.css | @media (prefers-reduced-motion: reduce) | *, *::before, *::after | animation-duration: 0.01ms',
        'app/globals.css | @media (prefers-reduced-motion: reduce) | *, *::before, *::after | animation-iteration-count: 1',
        'app/globals.css | @media (prefers-reduced-motion: reduce) | *, *::before, *::after | scroll-behavior: auto',
        'app/globals.css | @media (prefers-reduced-motion: reduce) | *, *::before, *::after | transition-duration: 0.01ms',
      ].sort()
    );
  });

  it('keeps critical first-paint, mobile-Safari and footer contracts intact', () => {
    const root = postcss.parse(readFileSync(globalsPath, 'utf8'), { from: globalsPath });
    const html = declarationsFor(root, 'html');
    const body = declarationsFor(root, 'body');
    const burger = declarationsFor(
      postcss.parse(readFileSync(burgerPath, 'utf8'), { from: burgerPath }),
      '.drawer[hidden]'
    );
    const mapPage = declarationsFor(root, ".app-page[data-page='map']");
    const noticeLayer = declarationsFor(root, '.notification-layer');
    const noticeLayerOpen = declarationsFor(root, '.notification-layer[data-open]');
    const noticeLayerScrim = declarationsFor(root, '.notification-layer[data-layer]');
    const source = root.toString();

    expect(html.get('background-color')).toBeTruthy();
    expect(body.get('background-color')).toBeTruthy();
    expect(burger.get('display')).toContain('none');
    expect(burger.get('pointer-events')).toContain('none');
    expect(mapPage.get('height')).toContain('100dvh');
    expect(source).toContain('100lvh - 100dvh + 80px');
    // iOS 26 Safari faerbt seine Leisten nach dem obersten fixierten Element,
    // das eine Viewport-Kante beruehrt (>= 80 % breit, >= 3 px hoch) — und
    // ignoriert theme-color. Die Meldungs-Huelle steht auf jeder Seite im DOM,
    // und behaelt die Farbe, solange der letzte Container einen Renderer hat.
    // Zugeklappt ist die Huelle deshalb display: none; fixiert erst mit
    // data-open, Vollbild erst mit dem Scrim.
    expect(noticeLayer.get('display')).toEqual(['none']);
    expect(noticeLayer.get('position')).toBeUndefined();
    expect(noticeLayerOpen.get('position')).toEqual(['fixed']);
    expect(noticeLayerOpen.get('height')).toEqual(['0']);
    expect(noticeLayerOpen.get('inset')).toBeUndefined();
    expect(noticeLayerOpen.get('bottom')).toBeUndefined();
    expect(noticeLayerScrim.get('inset')).toEqual(['0']);

    expect(source).toContain('.app-page:has([data-site-footer])');
    expect(readFileSync(siteFooterPath, 'utf8')).toContain('data-site-footer');
  });

  it('keeps navigation state local and forbids generated-class substring selectors', () => {
    const legacyNavigationSelectors: string[] = [];
    const generatedClassSelectors: string[] = [];

    for (const path of cssFiles(appDir)) {
      const root = postcss.parse(readFileSync(path, 'utf8'), { from: path });
      root.walkRules((rule) => {
        if (rule.selector.includes('[class*='))
          generatedClassSelectors.push(`${sourceName(path)}: ${rule.selector}`);
        if (
          path === globalsPath &&
          postcss.list
            .comma(rule.selector)
            .some((selector) => /\.(?:navbar(?:[-_]|\b)|burger-btn\b)/.test(selector))
        ) {
          legacyNavigationSelectors.push(`${sourceName(path)}: ${rule.selector}`);
        }
      });
    }

    const siteNav = readFileSync(siteNavPath, 'utf8');
    const component = readFileSync(siteNavComponentPath, 'utf8');
    expect(generatedClassSelectors).toEqual([]);
    expect(legacyNavigationSelectors).toEqual([]);
    expect(siteNav).toContain(".nav[data-nav-page='map']");
    expect(siteNav).toContain("data-visibility='hidden'");
    expect(siteNav).toContain("data-visibility='collapsed'");
    expect(component).toContain('data-nav-page={activePage}');
    expect(component).toContain('data-visibility="visible"');
  });

  it('keeps the consolidated login states and removes dead iteration hooks', () => {
    const root = postcss.parse(readFileSync(loginPath, 'utf8'), { from: loginPath });
    const localClasses = new Set<string>();
    root.walkRules((rule) => {
      for (const match of rule.selector.matchAll(/\.([A-Za-z_][\w-]*)/g))
        localClasses.add(match[1]);
    });

    for (const className of [
      'fieldLabel',
      'menuWord',
      'modalBenefitNote',
      'modalEyebrow',
      'slogan',
      'srOnly',
    ])
      expect(localClasses.has(className), className).toBe(false);
    expect(declarationsFor(root, '.address').get('text-align')).toContain('left');
  });
});
