import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/** The active controls share movement, theme surfaces and visual-viewport offsets. */

const CONTROLS = 'MapControls.module.css';
const FILTERS = 'MapFilters.module.css';

function cssRoot(moduleName: string) {
  return postcss.parse(
    readFileSync(fileURLToPath(new URL(`./${moduleName}`, import.meta.url)), 'utf8')
  );
}

/**
 * Last-winning value of `prop` for `className`, honouring source order across
 * every block — grouped selectors included. Media-scoped blocks are skipped
 * unless `media` is given, so this models the base cascade rather than one
 * viewport.
 */
function effective(
  moduleName: string,
  className: string,
  prop: string,
  media?: string
): string | undefined {
  let winner: string | undefined;
  cssRoot(moduleName).walkRules((rule) => {
    const atRules: string[] = [];
    let parent = rule.parent;
    while (parent && parent.type !== 'root') {
      if (parent.type === 'atrule') atRules.push(`@${parent.name} ${parent.params}`);
      parent = parent.parent;
    }
    const inMedia = atRules.length > 0;
    if (media ? !atRules.some((a) => a.includes(media)) : inMedia) return;

    const hits = rule.selectors.some((sel) => {
      const local = sel.replaceAll(/:global\([^)]*\)/g, '').trim();
      // Plain or compound reference to the class, not a descendant of it.
      return new RegExp(`\\.${className}(?![\\w-])`).test(local);
    });
    if (!hits) return;

    rule.walkDecls(prop, (decl) => {
      winner = decl.value;
    });
  });
  return winner;
}

describe('MapControls cascade', () => {
  it('animates transform on every control that retreats off the top edge', () => {
    // The toolbar and menu leave together on the tablet (full list, open
    // detail). If one of them loses `transform` from its transition it snaps
    // while the others glide.
    for (const control of ['mapBurger', 'mapSearchToolbar']) {
      const transition = effective(CONTROLS, control, 'transition');
      expect(transition, `${control} has no effective transition`).toBeDefined();
      expect(
        transition!.includes('transform'),
        `.${control} must transition transform — it retreats on the same trigger as the others. Got: ${transition}`
      ).toBe(true);
    }
  });

  it('keeps map controls on an opaque theme surface beneath their foil', () => {
    let surface: string | undefined;
    cssRoot(CONTROLS).walkRules((rule) => {
      const sel = rule.selector;
      if (sel.includes(':')) return;
      if (!['fab', 'panelToggle'].every((c) => sel.includes(`.${c}`)))
        return;
      rule.walkDecls('background-color', (d) => {
        surface = d.value;
      });
    });
    expect(surface, 'controls need an opaque surface above photos and pins').toBeDefined();
    expect(surface).toBe('var(--et-ground)');
  });

  it('pins the phone controls to the VISUAL viewport, not just the layout one', () => {
    /*
     * iOS does not shrink the layout viewport when the keyboard opens; it
     * slides the visual viewport down inside it. `position: fixed` anchors to
     * the layout viewport, so a control at `top: 14px` rides out of the visible
     * area, retreat animation or not.
     *
     * Both controls share one trigger and must share this too: if one of them
     * loses the offset it stays behind while the others follow, the same class
     * of drift that made them `fixed` in the first place.
     */
    const phone = '(max-width: 767.98px)';
    const tops = ['mapBurger', 'mapSearchToolbar'].map((control) => {
      const position = effective(CONTROLS, control, 'position', phone);
      expect(position, `.${control} is no longer fixed on phones`).toBe('fixed');
      const top = effective(CONTROLS, control, 'top', phone);
      expect(top, `.${control} has no effective phone top`).toBeDefined();
      expect(
        top!.includes('--map-visual-offset-top'),
        `.${control} does not follow the visual viewport — it will leave the screen when the iOS keyboard opens. Got: ${top}`
      ).toBe(true);
      return top;
    });

    expect(
      new Set(tops).size,
      `the two top-corner controls must resolve to the SAME top or they drift apart: ${tops.join(' | ')}`
    ).toBe(1);
  });


  it('keeps the hover lift on the locate control', () => {
    for (const control of ['fab']) {
      expect(
        effective(CONTROLS, control, 'transform', '(hover: hover)'),
        `.${control} lost its hover lift — it is not covered by the later 1px override`
      ).toBe('translateY(-2px)');
    }
  });

  it('keeps the phone map credit geometry anchor at the sheet edge', () => {
    const phone = '(max-width: 767.98px)';

    // The locate button lives in search; this anchor carries the map credit's
    // travel during a phone sheet gesture.
    expect(effective(CONTROLS, 'locateDock', 'top', phone)).toBe('calc(var(--edge-top) - var(--edge-ride))');
    /* The edge line, shared with the map credit: 14px above the resting edge. */
    const layout = readFileSync(fileURLToPath(new URL('./MapLayout.module.css', import.meta.url)), 'utf8');
    expect(layout).toContain('--edge-top: calc(var(--frame-edge) - 58px)');
    expect(layout).toContain('--frame-edge: calc(100dvh - var(--phone-list-sheet-visible))');
    expect(layout).toContain('--frame-edge: var(--detail-map-peek)');
    expect(layout).not.toContain('--edge-bottom');
    expect(effective(CONTROLS, 'locateDock', 'position', phone)).toBe('sticky');
  });
});

describe('MapFilters cascade', () => {
  it('wraps whole filter controls instead of cutting off the final control', () => {
    expect(effective(FILTERS, 'filterChipRow', 'flex-wrap')).toBe('wrap');
    expect(effective(FILTERS, 'filterChipRow', 'overflow-x')).toBeUndefined();
    expect(effective(FILTERS, 'filterChipLabel', 'white-space')).toBe('nowrap');
    expect(effective(FILTERS, 'filterChipLabel', 'text-overflow')).toBe('clip');
    expect(effective(FILTERS, 'filterChipLabel', 'overflow')).toBe('visible');
  });

  it('never breaks a chip label mid-word', () => {
    // "Kreuz-berg". Wrapping at spaces is fine; splitting a word is not.
    expect(effective(FILTERS, 'filterChipLabel', 'overflow-wrap')).not.toBe('anywhere');
    expect(effective(FILTERS, 'filterChipLabel', 'word-break')).not.toBe('break-all');
    expect(effective(FILTERS, 'filterChipLabel', 'hyphens')).not.toBe('auto');
  });
});

describe('MapControls press state', () => {
  it('gives the bare icon controls no surface while pressed', () => {
    // The locate icon retains its bare surface during press feedback.
    const offenders: string[] = [];
    cssRoot(CONTROLS).walkRules((rule) => {
      const pressed = rule.selectors.filter((sel) =>
        /\.fab(?![\w-])[^\s]*:active/.test(sel)
      );
      if (pressed.length === 0) return;
      rule.walkDecls(/^background/, (decl) => {
        offenders.push(`${pressed.join(', ')} { ${decl.prop}: ${decl.value} }`);
      });
    });
    expect(offenders).toEqual([]);
  });
});
