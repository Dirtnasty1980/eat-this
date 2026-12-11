import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

const moduleNames = [
  'MapLayout.module.css',
  'MapSheet.module.css',
  'MapControls.module.css',
  'MapMarkers.module.css',
  'MapSheetDetail.module.css',
  'RestaurantDetail.module.css',
  'MustEatDetail.module.css',
  'MapFilters.module.css',
  'MapListEmpty.module.css',
  'MapIntro.module.css',
  'RestaurantList.module.css',
  'RestaurantGalleryLightbox.module.css',
  'MustEatImageLightbox.module.css',
  'MustEatRevealOverlay.module.css',
  'ZoomCurtain.module.css',
] as const;

function modulePath(name: string) {
  return fileURLToPath(new URL(`./${name}`, import.meta.url));
}

function localClasses(name: string) {
  const root = postcss.parse(readFileSync(modulePath(name), 'utf8'));
  const classes = new Set<string>();
  root.walkRules((rule) => {
    const localSelector = rule.selector.replaceAll(/:global\([^)]*\)/g, '');
    for (const match of localSelector.matchAll(/\.([A-Za-z_][\w-]*)/g)) {
      if (!match[1].startsWith('maplibregl-')) classes.add(match[1]);
    }
  });
  return [...classes].sort();
}

function declarationsInMedia(name: string, selector: string, mediaParams: string) {
  const root = postcss.parse(readFileSync(modulePath(name), 'utf8'));
  const matches: Record<string, string>[] = [];

  root.walkRules((rule) => {
    if (rule.selector !== selector) return;
    const parent = rule.parent;
    if (parent?.type !== 'atrule' || parent.name !== 'media' || parent.params !== mediaParams) {
      return;
    }

    const declarations: Record<string, string> = {};
    rule.walkDecls((declaration) => {
      declarations[declaration.prop] = declaration.value;
    });
    matches.push(declarations);
  });

  return matches;
}

/** Every declaration of `selector` outside any at-rule, merged in source order. */
function topLevelDeclarations(name: string, selector: string) {
  const root = postcss.parse(readFileSync(modulePath(name), 'utf8'));
  const declarations: Record<string, string> = {};
  root.walkRules((rule) => {
    if (rule.parent?.type !== 'root') return;
    if (!rule.selector.split(',').some((part) => part.trim() === selector)) return;
    rule.walkDecls((declaration) => {
      declarations[declaration.prop] = declaration.value;
    });
  });
  return declarations;
}

describe('Map CSS architecture', () => {
  /* iOS 26 Safari tints status and URL bar after the fixed element it finds 4px
     inside the edge, mid-width, if that element spans >= 90% of the width; a
     blur without a solid colour comes out system grey, and so do see-through
     bars over the blur. Every zoom lays an opaque full-width cap on both edges,
     and the gallery's transparent swipe track stays off them so the probe hits
     the cap. */
  it('caps both edges of every photo zoom with an opaque colour', () => {
    for (const cap of ['.capTop', '.capBottom']) {
      const decl = topLevelDeclarations('ZoomCurtain.module.css', cap);
      expect(decl['background-color'], cap).toBe('var(--et-zoom-cap)');
    }
    const shared = topLevelDeclarations('ZoomCurtain.module.css', '.capTop');
    expect(shared.position).toBe('fixed');
    expect([shared.left, shared.right]).toEqual(['0', '0']);
    /* Flush with the edge, not reaching past it: a bottom cap running 100lvh
       beyond the viewport is not taken as an edge container, and the URL bar
       shows the page. */
    expect(topLevelDeclarations('ZoomCurtain.module.css', '.capTop').top).toBe('0');
    expect(topLevelDeclarations('ZoomCurtain.module.css', '.capBottom').bottom).toBe('0');
    for (const cap of ['.capTop', '.capBottom']) {
      expect(topLevelDeclarations('ZoomCurtain.module.css', cap).height, cap).toBe('var(--cap)');
    }

    const lb = 'RestaurantGalleryLightbox.module.css';
    expect(topLevelDeclarations(lb, '.galleryLb').position).toBe('static');
    expect(topLevelDeclarations(lb, '.galleryLbStage').top).toBe('6px');
    expect(topLevelDeclarations(lb, '.galleryLbStage').height).toBe('calc(100dvh - 12px)');
  });

  it('keeps every map module free of !important', () => {
    const important: string[] = [];

    for (const name of moduleNames) {
      const root = postcss.parse(readFileSync(modulePath(name), 'utf8'));
      root.walkDecls((declaration) => {
        if (declaration.important) important.push(`${name}: ${declaration.prop}`);
      });
    }

    expect(important).toEqual([]);
  });

  it('keeps the former monolith split by responsibility', () => {
    expect(existsSync(modulePath('map.module.css'))).toBe(false);
    expect(localClasses('MapLayout.module.css')).toEqual([
      'body',
      'liveMapLayer',
      'mapFrame',
      'mapLoading',
      'mapWrap',
      'shell',
    ]);
    expect(localClasses('MapSheet.module.css')).toEqual(['handle', 'list', 'listScroll']);
    expect(localClasses('MapMarkers.module.css')).toEqual([
      'markerRoot',
      'markerRootActive',
      'markerRootFree',
      'pinLogo',
      'pinLogoActive',
      'pinLogoArt',
      'pinLogoEnter',
      'pinLogoHasMust',
      'userLoc',
      'userLocAvatar',
    ]);
  });

  it('reveals the markers with movement, never with an opacity fade', () => {
    /*
     * Entry motion on a brand surface translates (and may rotate); it does not
     * fade. The pins are held back until the basemap has painted
     * (MapCanvasLayer), so they have to arrive, which is when someone reaches
     * for `opacity`.
     */
    const root = postcss.parse(readFileSync(modulePath('MapMarkers.module.css'), 'utf8'));
    const frames: string[] = [];
    root.walkAtRules('keyframes', (rule) => {
      rule.walkDecls((decl) => {
        expect(
          decl.prop,
          `@keyframes ${rule.params} animates ${decl.prop} — entry motion must translate, not fade`
        ).not.toBe('opacity');
        frames.push(rule.params);
      });
    });

    expect(frames, 'the marker drop-in keyframes went missing').toContain('pinDrop');
  });

  it('uses stable data contracts between layout, sheet and controls', () => {
    const controls = readFileSync(modulePath('MapControls.module.css'), 'utf8');
    const sheet = readFileSync(modulePath('MapSheet.module.css'), 'utf8');

    expect(controls).toContain(':global([data-map-body]');
    expect(sheet).toContain(':global([data-map-body]');
    expect(controls).not.toMatch(/\.body(?:\[|\s|:)/);
    expect(sheet).not.toMatch(/\.(?:body|shell)(?:\[|\s|:)/);
  });

  it('keeps the phone Must Eat takeover in flow for Safari browser chrome', () => {
    const mustEatRules = declarationsInMedia(
      'MapSheet.module.css',
      ".list[data-view='detail'][data-detail-kind='must-eat']",
      '(max-width: 767.98px)'
    );
    const layout = readFileSync(modulePath('MapLayout.module.css'), 'utf8');

    expect(mustEatRules).toEqual([
      expect.objectContaining({
        width: '100%',
        height: '100dvh',
        'min-height': '100dvh',
        overflow: 'hidden',
      }),
    ]);
    /* In flow: the phone sheet is `position: relative` and nothing fixes the
       takeover on phones. */
    const phoneList = declarationsInMedia('MapSheet.module.css', '.list', '(max-width: 767.98px)');
    expect(phoneList).toEqual([expect.objectContaining({ position: 'relative' })]);
    expect(mustEatRules[0]).not.toHaveProperty('position');
    /* The takeover lies over the map's frame by exactly the frame's height
       (100lvh); with 100dvh it would sit a toolbar height low on the iPhone and
       the page would scroll. */
    const mapHeight = declarationsInMedia(
      'MapLayout.module.css',
      '.mapFrame',
      '(max-width: 767.98px)'
    )
      .map((d) => d.height)
      .find(Boolean);
    expect(mapHeight).toBe('100lvh');
    expect(mustEatRules[0]['margin-top']).toBe(`-${mapHeight}`);
    expect(layout).not.toContain("html:has(.shell [data-map-sheet][data-detail-kind='must-eat'])");
  });

  /* iOS 26 Safari färbt seine Leisten nach der background-color des obersten
     fixierten oder sticky Elements an der Viewport-Kante und ignoriert
     theme-color. Auf dem Telefon ist das der sticky Karten-Wrapper, an beiden
     Kanten; transparent hieße Systemgrau. Deckend bleibt er.

     In Ink: Die Map steht auf demselben Grund wie der Rest der Seite, also
     sollen die Leisten dunkel werden. Was der Test festhält, ist die Deckung:
     Eine transparente Fassung fällt hier durch, egal in welcher Farbe. */
  it('paints the phone map wrapper opaque, clear of the top edge, touching the bottom', () => {
    const wrapRules = declarationsInMedia(
      'MapLayout.module.css',
      '.mapWrap',
      '(max-width: 767.98px)'
    );

    expect(wrapRules).toEqual([
      expect.objectContaining({
        /* Fixed in the map frame (see 'covers the strip with the map frame'). */
        position: 'fixed',
        /* Off the top edge by --map-top-gap, so iOS 26 Safari shows what is
           under its status bar instead of filling it with the wrapper's ink. */
        top: 'var(--map-top-gap, 0px)',
        /* Runtime geometry stays stable through browser-toolbar resizing. */
        height: 'var(--map-canvas-height, 100lvh)',
        'background-color': 'var(--map-collage-paper, #fff)',
      }),
    ]);
  });

  it('keeps the phone detail map live, full height behind the resting peek', () => {
    const section = readFileSync(
      fileURLToPath(new URL('../MapSection.tsx', import.meta.url)),
      'utf8'
    );
    const camera = readFileSync(
      fileURLToPath(new URL('../../../lib/map/useMapCamera.ts', import.meta.url)),
      'utf8'
    );
    const body = readFileSync(modulePath('MapSectionBody.tsx'), 'utf8');
    const shellRules = declarationsInMedia(
      'MapLayout.module.css',
      '.shell',
      '(max-width: 767.98px)'
    );
    const layoutRules = declarationsInMedia(
      'MapLayout.module.css',
      ".body[data-map-view='detail'][data-detail-kind='restaurant'] .mapWrap",
      '(max-width: 767.98px)'
    );
    const listRules = declarationsInMedia('MapSheet.module.css', '.list', '(max-width: 767.98px)');
    const sheetRules = declarationsInMedia(
      'MapSheet.module.css',
      ".list[data-view='detail']",
      '(max-width: 767.98px)'
    );

    expect(shellRules).toEqual([
      expect.objectContaining({
        /* lvh: a dvh strip resizes with Safari's toolbar. */
        '--detail-map-peek': '50lvh',
      }),
    ]);
    /* 28 is the number that has to stay in step with LIST_REST_VISIBLE_DVH in
     * phoneSheetSnaps.ts. */
    const rest = shellRules[0]['--phone-list-sheet-visible'];
    expect(rest, 'the phone sheet lost its resting stop').toBeDefined();
    expect(rest, 'the resting stop must stay at 28dvh (= LIST_REST_VISIBLE_DVH)').toBe('28dvh');
    expect(listRules).toEqual([
      expect.objectContaining({
        /* The map's frame above ends 12px below the resting edge. */
        'margin-top': '-12px',
        /* The last stop is only reachable if the list is at least a viewport
           tall — see phoneSheetSnaps.ts. */
        'min-height': 'calc(100dvh + var(--map-bar-overhang, 0px))',
      }),
    ]);
    /* The restaurant detail keeps the list's full-height map — a map bounded to
       the peek leaves black below it once the sheet is pulled lower — and does
       not clip it: the canvas reaches up under the status bar. */
    expect(layoutRules).toEqual([]);
    /* The viewport-tall minimum comes from the phone `.list` (above). */
    expect(sheetRules).toEqual([expect.objectContaining({ 'margin-top': '0' })]);
    expect(
      declarationsInMedia(
        'MapSheet.module.css',
        ".list[data-view='detail'][data-detail-kind='restaurant']",
        '(max-width: 767.98px)'
      )
    ).toEqual([
      expect.objectContaining({ 'margin-top': '-12px' }),
    ]);
    expect(section).not.toContain("mapWrap.style.visibility = 'hidden'");
    /* The camera measures the compact canvas before it flies (useMapCamera). */
    expect(camera).toMatch(/map\.resize\(\);\s+flyToSpot\(/);
    expect(body).toContain("? 'restaurant'");
    expect(body).not.toContain('StaticDetailMapPeek');
  });

  it('rests the filter header below the map strip, which covers the status-bar band', () => {
    const mapPage = readFileSync(
      fileURLToPath(new URL('../../[locale]/(spa)/map/page.tsx', import.meta.url)),
      'utf8'
    );
    const headerRules = declarationsInMedia(
      'MapFilters.module.css',
      '.listHeader',
      '(max-width: 767.98px)'
    );

    expect(mapPage).toContain('themeColor: null');
    expect(mapPage).not.toContain("themeColor: '#15120e'");

    /* The header rests BELOW the band — and below the map strip under it
       (--map-strip already carries the inset). Pinning it at 0 and carrying
       the inset as padding instead reserves that space at every scroll
       position, which shows up as dead whitespace above the chips at the
       resting stop. */
    expect(headerRules).toEqual([
      expect.objectContaining({
        position: 'sticky',
        top: 'var(--map-strip, env(safe-area-inset-top, 0px))',
      }),
    ]);
  });

  /* The map strip is the real map, and no row may show in it. On the phone the
     map sits in a frame that lies over the sheet and ends at the sheet's top
     edge — sticky, so that edge stops at the strip line (MapLayout.module.css,
     "The map frame"). Layout the browser scrolls itself: a cut drawn from a
     scroll timeline runs ahead of or behind the page on an iOS flick. */
  it('covers the strip with the map frame, laid out with the page', () => {
    const phone = '(max-width: 767.98px)';
    /* One rule for both views that show the map. */
    const frame = declarationsInMedia(
      'MapLayout.module.css',
      ".body[data-map-view='list'] .mapFrame,\n  .body[data-map-view='detail'][data-detail-kind='restaurant'] .mapFrame",
      phone
    );
    expect(frame).toEqual([
      expect.objectContaining({
        position: 'sticky',
        /* Its lower edge (12px past the sheet's top) sticks 12px below the line. */
        top: 'calc(var(--map-strip) - var(--frame-edge))',
        height: 'calc(var(--frame-edge) + 12px)',
        /* A clip-path cuts the fixed map inside; overflow would not. */
        'clip-path': 'inset(-100lvh 0 0 0)',
        /* Over the sheet (auto), under its bars (8). */
        'z-index': '7',
      }),
    ]);
    /* Fixed, not sticky: a sticky map in the clipping sticky frame lost its
       pins mid-flick in WebKit. */
    expect(declarationsInMedia('MapLayout.module.css', '.mapWrap', phone)).toEqual([
      expect.objectContaining({ position: 'fixed' }),
    ]);
    /* While a grip gesture moves the sheet, the frame steps behind it. */
    expect(
      declarationsInMedia(
        'MapLayout.module.css',
        ".body[data-map-view='list'] .mapFrame[data-following],\n  .body[data-map-view='detail'][data-detail-kind='restaurant'] .mapFrame[data-following]",
        phone
      )
    ).toEqual([{ 'z-index': 'auto', 'clip-path': 'none' }]);
    for (const [file, selector] of [
      ['MapFilters.module.css', '.listHeader'],
      ['MapSheet.module.css', ".list[data-view='detail'][data-detail-kind='restaurant'] > .handle"],
    ] as const) {
      expect(declarationsInMedia(file, selector, phone)).toEqual([
        expect.objectContaining({ 'z-index': '8' }),
      ]);
    }
    for (const file of ['MapLayout.module.css', 'MapSheet.module.css']) {
      const css = readFileSync(modulePath(file), 'utf8');
      expect(css, `${file} cuts on a scroll timeline again`).not.toMatch(/strip-cut|stripWindow/);
    }
  });

  /* The covered state inherits the name slot from the revealed one at every
     width, so the proximity copy does not shift when the card is revealed. */
  it('gives the locked Must Eat no name slot of its own', () => {
    for (const media of [
      '(max-width: 1023.98px)',
      '(min-width: 768px) and (max-width: 1023.98px)',
      '(min-width: 1024px)',
    ]) {
      const lockedMidRules = ['.fdMid.fdMidLocked', '.detail .fdMid.fdMidLocked'].flatMap(
        (selector) => declarationsInMedia('MustEatDetail.module.css', selector, media)
      );

      for (const rule of lockedMidRules) {
        expect(rule, `${media} setzt wieder einen eigenen Namens-Slot`).not.toHaveProperty(
          '--me-name-slot'
        );
      }
    }
  });

  it('contains only the MapLibre controls that are actually mounted', () => {
    const layout = readFileSync(modulePath('MapLayout.module.css'), 'utf8');
    const controls = readFileSync(modulePath('MapControls.module.css'), 'utf8');

    expect(layout).toContain('maplibregl-canvas');
    expect(layout).toContain('maplibregl-ctrl-attrib');
    expect(layout).toContain('maplibregl-ctrl-bottom-left');
    expect(`${layout}\n${controls}`).not.toMatch(
      /maplibregl-(?:ctrl-group|ctrl-top-left|ctrl-top-right|ctrl-bottom-right)/
    );
    expect(controls).not.toContain('.mapBurger img');
  });
});
