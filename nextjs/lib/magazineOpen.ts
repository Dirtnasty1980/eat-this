import gsap from 'gsap';
import classes from '@/app/components/MagazineOpen.module.css';
import { BRAND_WORDMARK } from '@/lib/constants';
/**
 * Ein Heft aufschlagen (02.10.2026, Ansage: „wenn man auf einen Artikel
 * klickt, öffnet sich das Magazin, und man landet im Artikel"). Läuft auf
 * jedem Heft, das MagazineLink trägt — Startseite, Magazin-Index, „Weitere
 * Ausgaben" unter dem Artikel.
 *
 * Drei Takte über einer eigenen Ebene, der Artikel lädt währenddessen darunter:
 *
 * 1. Das Heft hebt sich von seinem Platz in die Mitte und wird gross. Der
 *    Hintergrund breitet sich als Kreis um das Heft aus.
 * 2. Sobald der Artikel darunter steht, schwingt der Umschlag am Rücken auf.
 *    Auf der rechten Seite steht schon der Artikel — der echte, verkleinert
 *    wie eine gedruckte Seite: sein erster Bildschirm, ohne die Kopfleiste
 *    der Website (Ansagen 02.10.: „beim Aufklappen muss der Artikel schon auf
 *    der Seite stehen, dann zoomt man rein" — „ohne Header").
 * 3. Das aufgeklappte Heft steht kurz ganz im Bild. Beim Heranzoomen gehen
 *    die linke Innenseite und der Schatten aus dem Bild. Die rechte Seite
 *    wächst mit dem Artikel bis an den Rand, dann erscheint die Kopfleiste.
 *
 * Der Artikel auf der Seite ist die echte Seite unter der Ebene, durch die
 * rechte Seite hindurch gesehen und per Transform auf deren Fläche gelegt.
 * Die Seite bewegt sich in jedem Takt linear im Fortschritt derselben Kurve —
 * deshalb bleibt der Artikel mit gleicher Kurve und gleicher Dauer auf ihr.
 *
 * Mit reduzierter Bewegung oder ohne Web Animations navigiert der Link
 * direkt zum Artikel.
 */

interface Options {
  link: HTMLElement;
  cover: HTMLElement;
  /** Slug of the article — its page in the DOM ends the wait. */
  slug: string;
  /** Change the route only once the table covers the page, else the article
   *  would show around the rising cover. */
  navigate: () => void;
}

const IDENTITY = 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)';
/** Longest wait for the article before the magazine opens anyway. */
const LANDING_TIMEOUT = 6000;
/** Longest wait for the lead photo, so the window does not open on a hole. */
const PHOTO_TIMEOUT = 700;

const LIFT = { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
// Die Doppelseite bekommt schon beim Anheben der freien Kante Platz.
const OPEN = { duration: 820, easing: 'cubic-bezier(0.18, 0.78, 0.28, 1)' };
const SPREAD_HOLD = 160;
const ENTER = { duration: 480, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' };
const NAV = { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

const STRIPS = 6;
const TURN_STEPS = 48;
const COVER_PERSPECTIVE = 4.25; // In Breiten des geschlossenen Hefts.

let busy = false;

/** Lokaler Winkel entlang des Umschlags, von 0 am Rücken bis 1 am Rand.
 *  Die freie Kante hebt sich zuerst. Die Wölbung nimmt schon vor der
 *  Hälfte ab, bis das Papier flach auf der anderen Seite liegt. */
export function coverAngle(progress: number, across: number): number {
  const curl = 64 * Math.sin(Math.PI * progress ** 0.7);
  return 180 * progress + curl * across ** 1.35;
}

function div(className: string) {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

/** The preview and full turn share both the artwork and the bending surface. */
export function makeSheet(book: HTMLElement, cover: HTMLElement, width: number, start = 0) {
  const peek = book.hasAttribute('data-sheet');
  const count = peek || start ? 12 : STRIPS;
  // Die Innenseite des Umschlags: oben dieselbe Heftzeile wie vorn, unten
  // klein das Logo — wie das Impressum eines Hefts.
  const folioText = cover.querySelector('[data-cover-folio]')?.textContent ?? '';
  const inside = () => {
    const el = div(classes.inside);
    if (folioText) {
      const folio = document.createElement('span');
      folio.className = classes.backFolio;
      folio.textContent = folioText;
      el.append(folio);
    }
    const mark = document.createElement('img');
    mark.className = classes.backMark;
    mark.src = BRAND_WORDMARK.src;
    mark.alt = '';
    el.append(mark);
    return el;
  };
  // The frame also holds the live preview. Clone only the flat artwork.
  const artwork = cover.querySelector('[data-cover-look]') ?? cover;
  const skin = () => {
    const el = div(classes.skin);
    const clone = artwork.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-magazine-cover');
    clone.removeAttribute('data-cover-issue');
    clone.querySelectorAll('img').forEach((img) => {
      img.loading = 'eager';
    });
    el.append(clone);
    return el;
  };

  const stripW = width / count;
  // The grazing angle of the open cover can project several paper pixels
  // onto one screen pixel. Let the next strip cover that edge.
  const overlap = peek ? 5 : 2;
  const strips: HTMLElement[] = [];
  for (let i = 0; i < count; i++) {
    const strip = div(classes.strip);
    strip.style.left = `${i * stripW}px`;
    strip.style.width = `${stripW + (i < count - 1 ? overlap : 0)}px`;
    const front = div(classes.front);
    const outside = skin();
    outside.style.width = `${width}px`;
    outside.style.left = `${-i * stripW}px`;
    front.append(outside);
    strip.append(front);
    // Hover stops just before the free edge turns over. Only the full
    // opening needs an inside face (and its backface compositing).
    if (!peek) {
      const back = div(classes.back);
      const inner = inside();
      inner.style.width = `${width}px`;
      inner.style.left = `${-(width - (i + 1) * stripW)}px`;
      back.append(inner);
      strip.append(back);
    }
    book.append(strip);
    strips.push(strip);
  }
  if (start) {
    const pose = sheetPose(start, width, count);
    strips.forEach((strip, i) => { strip.style.transform = pose[i]; });
  }
  return { strips, inside };
}

// Integrate the local tangent so adjoining strips always meet.
export function sheetPose(progress: number, width: number, count: number) {
  let x = 0;
  let z = 0;
  const step = width / count;
  // The upper corner rises a little faster than the bottom. Match each
  // strip's slope to the next hinge so the paper edge stays continuous.
  const lift = -width * .061 * Math.sin(Math.PI * progress ** .7);
  const height = (i: number) => lift * (i / count) ** 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = coverAngle(progress, i / (count - 1));
    const y = height(i);
    const shear = Math.atan((height(i + 1) - y) / step);
    const transform = `translate3d(${x - i * step}px, ${y}px, ${z}px) rotateY(${-angle}deg) skewY(${shear}rad)`;
    x += step * Math.cos(angle * Math.PI / 180);
    z += step * Math.sin(angle * Math.PI / 180);
    return transform;
  });
}

/** Der GSAP-Verlauf wird vorab in Keyframes umgerechnet. So bewegt der
 *  Browser die 3D-Flächen, während der Artikel fertig rendert. Welche Seite
 *  eines Streifens man sieht, entscheidet `backface-visibility` in derselben
 *  Ebene wie die Drehung. Ein Tausch per Skript hinkt in Safari der Drehung
 *  nach, und das Titelbild blitzt auf der Innenseite auf. */
function turnCover(strips: HTMLElement[], gutter: HTMLElement, width: number, start = 0): void {
  const ease = gsap.parseEase('power2.inOut');
  const progress = Array.from({ length: TURN_STEPS + 1 }, (_, step) => ease(step / TURN_STEPS));
  const frames = progress.map(p => sheetPose(start + (1 - start) * p, width, strips.length));
  const timing = { duration: OPEN.duration, fill: 'both' } as const;
  for (const [index, strip] of strips.entries()) {
    strip.animate(frames.map(frame => ({ transform: frame[index] })), timing);
  }

  gutter.animate(progress.map((p) => ({
    transform: `scaleX(${1 + 3.5 * Math.sin(Math.PI * p)})`,
  })), timing);
}

export function canOpenMagazine(): boolean {
  if (typeof window === 'undefined' || typeof Element === 'undefined') return false;
  if (typeof Element.prototype.animate !== 'function') return false;
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A rendered frame — with a timer behind it, because a hidden tab never
 *  paints and rAF would wait forever. */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
    setTimeout(resolve, 100);
  });

/** Wait until the page draws smoothly again — a few frames in a row, each
 *  on time. Right after the route change the browser is busy building the
 *  article; a turn started then ran out while nothing was drawn, and Safari
 *  showed the magazine shut in one frame and open in the next. Never longer
 *  than `limit`: the magazine waits shut meanwhile. */
function settled(limit = 1200): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    let last = start;
    let smooth = 0;
    const tick = (now: number) => {
      smooth = now - last < 34 ? smooth + 1 : 0;
      last = now;
      if (smooth >= 4 || now - start > limit) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(resolve, limit + 200);
  });
}

/** Wait for an animation. The timer is only the net for a tab that went to
 *  the background mid-way — generous, so a slow frame never cuts a take
 *  short and starts the next one early. */
function done(animation: Animation, timing: { duration: number }): Promise<void> {
  return Promise.race([
    animation.finished.then(() => undefined),
    sleep(timing.duration * 3 + 1000),
  ]).catch(() => undefined);
}

function waitFor(selector: string, timeout: number): Promise<Element | null> {
  return new Promise((resolve) => {
    const found = document.querySelector(selector);
    if (found) {
      resolve(found);
      return;
    }
    const finish = (el: Element | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(el);
    };
    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) finish(el);
    });
    const timer = setTimeout(() => finish(null), timeout);
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

async function photoReady(page: Element): Promise<void> {
  const photo = page.querySelector('header img');
  if (!(photo instanceof HTMLImageElement) || photo.complete) return;
  await Promise.race([photo.decode().catch(() => undefined), sleep(PHOTO_TIMEOUT)]);
}

/** Size and place of the closed magazine: centred, upright 3:4, as large as
 *  the window allows with room around it. Opened, the whole spread — cover on
 *  the left, the article on the right — has to be seen (Ansage: „das Magazin
 *  muss aufklappen, und da drin steht der Artikel"): it moves half a page
 *  right to sit in the middle, and where two pages are wider than the window
 *  (every phone) it shrinks until they fit. */
export function bookGeometry(vw: number, vh: number) {
  const narrow = vw < 768;
  const h = Math.min(vh * 0.74, 720, (narrow ? vw * 0.76 : vw * 0.38) / 0.75);
  const w = h * 0.75;
  // Reserve room for the projected edge while the cover is still curved.
  const spread = Math.min(1, (vw - 56) / (2 * w));
  return {
    w,
    h,
    left: (vw - w) / 2,
    top: (vh - h) / 2,
    spread,
    shift: (w / 2) * spread,
    scaleX: vw / w,
    scaleY: vh / h,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const EDGES = ['left', 'right', 'top', 'bottom'] as const;
type Edge = (typeof EDGES)[number];

/** Um die rechte Seite liegt der Tisch als vier fensterhohe bzw. -breite
 *  Bahnen, jede bündig an eine Kante der Seite geschoben. Sie bewegen sich
 *  per Transform und damit im selben Takt wie Heft und Artikel. Ein
 *  Fenster per clip-path rechnet Safari im Hauptthread: es hinkt dem Heft
 *  nach, und unter dem Heft blitzt der Artikel auf. */
export function edgeAt(edge: Edge, { x, y, w, h }: Rect, vw: number, vh: number): string {
  switch (edge) {
    case 'left':
      return `translate(${x - vw}px, 0px)`;
    case 'right':
      return `translate(${x + w}px, 0px)`;
    case 'top':
      return `translate(0px, ${y - vh}px)`;
    case 'bottom':
      return `translate(0px, ${y + h}px)`;
  }
}

/** Where the right page lies: closed in the middle, opened in the spread,
 *  and at the end as the whole window. Mirrors the book's transforms (centre
 *  origin), so each state can be computed without reading the screen. */
export function pageRects(g: ReturnType<typeof bookGeometry>, vw: number, vh: number) {
  const cx = g.left + g.w / 2;
  const cy = g.top + g.h / 2;
  return {
    closed: { x: g.left, y: g.top, w: g.w, h: g.h },
    open: {
      x: cx + g.shift - (g.spread * g.w) / 2,
      y: cy - (g.spread * g.h) / 2,
      w: g.spread * g.w,
      h: g.spread * g.h,
    },
    full: { x: 0, y: 0, w: vw, h: vh },
  };
}

/** The article's first screen (`sw` × `sh`, below the site's header) shrunk
 *  onto a page: as large as it fits whole, centred across, from the top. Wide
 *  windows fill the width (and the page shows how the text runs on below), a
 *  phone's tall screen fills the height and leaves ink margins — the article
 *  ground. */
export function onPage(r: Rect, sw: number, sh: number) {
  const k = Math.min(r.w / sw, r.h / sh);
  return { k, x: r.x + (r.w - k * sw) / 2, y: r.y };
}

/** Transform (origin top left) that lays the article, standing at `at` on
 *  the screen, onto the page. */
function placeOn(page: Rect, vw: number, vh: number, at: DOMRect): string {
  const m = onPage(page, vw, vh - at.top);
  return `translate(${m.x - at.left}px, ${m.y - at.top}px) scale(${m.k})`;
}

/** Returns false when the link should navigate on its own. */
export function openMagazine(options: Options): boolean {
  if (busy || !canOpenMagazine()) return false;
  busy = true;
  let navigated = false;
  const navigate = () => {
    if (navigated) return;
    navigated = true;
    options.navigate();
  };
  void run({ ...options, navigate })
    // Bricht die Bewegung ab, führt der Tipp trotzdem in den Artikel — der
    // Link hat seinen eigenen Klick schon abgefangen.
    .catch(() => navigate())
    .finally(() => {
      busy = false;
    });
  return true;
}

async function run({ link, cover, slug, navigate }: Options) {
  const landing = `[data-page="news-article"][data-article-slug="${CSS.escape(slug)}"]`;
  const overlay = document.createElement('div');
  overlay.className = classes.overlay;
  overlay.setAttribute('aria-hidden', 'true');
  // Kein Scrollen unter der Ebene: der Artikel soll oben ankommen.
  const block = (event: Event) => event.preventDefault();
  overlay.addEventListener('wheel', block, { passive: false });
  overlay.addEventListener('touchmove', block, { passive: false });

  const table = div(classes.table);
  const book = div(classes.book);
  const paper = div(classes.paper);
  paper.setAttribute('aria-hidden', 'true');
  const shadow = div(classes.shadow);
  const gutter = div(classes.gutter);
  book.append(shadow, gutter);
  overlay.append(table, book);

  // Continue from the exact paper curve, including clicks mid-peek.
  const preview = link.querySelector<HTMLElement>('[data-issue-preview]');
  const start = Number(preview?.dataset.turn || 0);
  const from = cover.getBoundingClientRect();
  const style = getComputedStyle(link);
  const tilt = style.transform && style.transform !== 'none' ? style.transform : IDENTITY;
  // Bei Links mit Artikeltext ist nur die Hülle um das Heft gedreht.
  const wrapper = cover.parentElement;
  const rotation = wrapper && wrapper !== link ? getComputedStyle(wrapper).rotate : 'none';
  const turn = [getComputedStyle(cover).rotate, rotation, style.rotate]
    .find(value => value && value !== 'none') ?? '0deg';

  // Was auf die Seite gelegt wird (der Artikel) und wie es dort hinkommt.
  const scene: { el: HTMLElement; at: DOMRect; background: string }[] = [];
  const nav = document.getElementById('navbar');
  const sceneAnimations: Animation[] = [];

  document.body.append(overlay);
  // Ab hier räumt `finally` auf: die Ebene deckt die ganze Seite, sie darf
  // nach keinem Fehler stehen bleiben.
  try {
    const vw = overlay.clientWidth;
    const vh = overlay.clientHeight;
    const g = bookGeometry(vw, vh);
    Object.assign(book.style, {
      left: `${g.left}px`,
      top: `${g.top}px`,
      width: `${g.w}px`,
      height: `${g.h}px`,
      perspective: `${g.w * COVER_PERSPECTIVE}px`,
    });

    // Jeder Streifen zeigt seinen Ausschnitt der Titelseite und der
    // Innenseite. Deren Ausschnitte laufen vom Rücken aus nach links.
    let previewPage: HTMLElement | undefined;
    if (preview && start) {
      previewPage = document.createElement('div');
      Object.assign(previewPage.style, { position: 'absolute', inset: '0', containerType: 'inline-size' });
      const column = preview.cloneNode(true) as HTMLElement;
      Object.assign(column.style, {
        visibility: 'visible', width: `${cover.offsetWidth}px`, height: `${cover.offsetHeight}px`,
        transformOrigin: 'top left', transform: `scale(${g.w / cover.offsetWidth})`,
      });
      previewPage.append(column);
      book.insertBefore(previewPage, gutter);
      book.animate([
        { perspective: `${g.w * 10.5}px`, perspectiveOrigin: '0% 62%' },
        { perspective: `${g.w * COVER_PERSPECTIVE}px`, perspectiveOrigin: '50% 50%' },
      ], LIFT);
    }
    const { strips, inside } = makeSheet(book, cover, g.w, start);
    // Die flache Innenseite für danach; ihr Logo ist bis dahin dekodiert.
    const openInside = inside();
    openInside.style.left = `${-g.w}px`;
    openInside.style.width = `${g.w}px`;
    const insideReady = Promise.race([
      openInside.querySelector('img')?.decode().catch(() => undefined),
      sleep(PHOTO_TIMEOUT),
    ]);

    const startX = from.left + from.width / 2 - (g.left + g.w / 2);
    const startY = from.top + from.height / 2 - (g.top + g.h / 2);
    const startScale = (cover.offsetWidth || from.width) / g.w;
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    const reach = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy));

    link.style.visibility = 'hidden';

    // 1 — hochheben, der Tisch zieht sich zu.
    const lift = book.animate(
      [
        {
          transform: `translate(${startX}px, ${startY}px) scale(${startScale}) rotate(${turn}) ${tilt}`,
        },
        { transform: `translate(0px, 0px) scale(1) rotate(0deg) ${IDENTITY}` },
      ],
      { ...LIFT, fill: 'forwards' }
    );
    const close = table.animate(
      [
        { clipPath: `circle(0px at ${cx}px ${cy}px)` },
        { clipPath: `circle(${reach}px at ${cx}px ${cy}px)` },
      ],
      { ...LIFT, fill: 'forwards' }
    );
    await Promise.all([done(lift, LIFT), done(close, LIFT)]);
    close.cancel();
    // The table covers the viewport before navigation reveals the article.
    navigate();
    const landed = await waitFor(landing, LANDING_TIMEOUT);
    if (landed) await photoReady(landed);
    await nextFrame();
    await settled();

    // Den Artikel auf die Seite legen, bevor sie sichtbar wird. Die
    // Kopfleiste der Website gehört nicht auf die Heftseite: sie wartet über
    // dem Rand, bis man gelandet ist. Ohne Übergang — sie klappt am Telefon
    // per `transition` weg, und ein laufender Übergang schlüge jede Animation.
    const rects = pageRects(g, vw, vh);
    const paperOn = (r: Rect) =>
      `translate(${r.x}px, ${r.y}px) scale(${r.w / vw}, ${r.h / vh})`;
    if (nav) {
      nav.style.transition = 'none';
      nav.style.transform = 'translateY(calc(-100% - 2px))';
    }
    // Der Tisch wird zu vier Bahnen um die noch geschlossene Seite. Das
    // Fenster liegt genau unter dem Umschlag — man sieht keinen Wechsel.
    const edges = EDGES.map((edge) => {
      const el = div(classes.edge);
      el.style.transform = edgeAt(edge, rects.closed, vw, vh);
      book.before(el);
      return { edge, el };
    });
    table.remove();
    if (landed instanceof HTMLElement) {
      const at = landed.getBoundingClientRect();
      scene.push({ el: landed, at, background: landed.style.backgroundColor });
      landed.style.backgroundColor = 'var(--article-ground)';
      // A tall phone article leaves margins inside the wider magazine page.
      // Give the whole sheet its theme colour without lightening the canvas
      // outside the sheet (Safari's viewport-edge flash protection).
      Object.assign(paper.style, {
        width: `${vw}px`,
        height: `${vh}px`,
        backgroundColor: getComputedStyle(landed).backgroundColor,
        transform: paperOn(rects.closed),
      });
      landed.before(paper);
      landed.style.transformOrigin = '0 0';
      landed.style.transform = placeOn(rects.closed, vw, vh, at);
      // Nur zeichnen, was auf der Seite zu sehen ist: verkleinert zeigt sie
      // am meisten vom Artikel, und der ist fast 10 000px lang — als eine
      // Ebene war das in Safari zu schwer für eine flüssige Drehung.
      const shown = rects.closed.h / onPage(rects.closed, vw, vh - at.top).k;
      const keep = Math.max(shown, vh - at.top) + 40;
      landed.style.clipPath = `inset(0 0 ${Math.max(0, at.height - keep)}px 0)`;
    }
    // Das Fenster im Tisch folgt der rechten Seite. Der Artikel endet an
    // seinem Platz unter der Kopfleiste.
    const moveScene = (fromRect: Rect, toRect: Rect | null, timing: typeof OPEN) => {
      const pageRect = toRect ?? rects.full;
      const animations = [
        ...edges.map(({ edge, el }) =>
          el.animate(
            [
              { transform: edgeAt(edge, fromRect, vw, vh) },
              { transform: edgeAt(edge, pageRect, vw, vh) },
            ],
            { ...timing, fill: 'both' }
          )
        ),
        ...scene.map(({ el, at }) =>
          el.animate(
            [
              { transform: placeOn(fromRect, vw, vh, at) },
              { transform: toRect ? placeOn(toRect, vw, vh, at) : 'translate(0px, 0px) scale(1)' },
            ],
            { ...timing, fill: 'forwards' }
          )
        ),
      ];
      if (paper.isConnected) {
        animations.push(paper.animate(
          [{ transform: paperOn(fromRect) }, { transform: paperOn(pageRect) }],
          { ...timing, fill: 'forwards' }
        ));
      }
      return animations;
    };

    // Erst zeichnen, was neu liegt (Artikel, Papier, Tischbahnen), dann
    // bewegen. Sonst fällt diese Arbeit in den ersten Takt, und Safari zeigt
    // das Heft mit einem Sprung schon ein Stück kleiner.
    await nextFrame();
    await nextFrame();

    // 2 — aufschlagen. Auf der rechten Seite steht schon der Artikel.
    gutter.style.visibility = 'visible';
    previewPage?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    turnCover(strips, gutter, g.w, start);
    const centre = book.animate(
      [
        { transform: 'translateX(0px) scale(1)' },
        { transform: `translateX(${g.shift}px) scale(${g.spread})` },
      ],
      { ...OPEN, fill: 'forwards' }
    );
    sceneAnimations.push(...moveScene(rects.closed, rects.open, OPEN));
    await done(centre, OPEN);
    previewPage?.remove();

    // Lay down a flat inside cover once the turn ends. The front artwork
    // and its 3D strips leave the scene before Safari scales the spread.
    // Die Streifen gehen erst, wenn die flache Innenseite schon gezeichnet
    // ist — sonst fehlt ihr Logo in Safari für ein Bild.
    await insideReady;
    book.append(openInside);
    await nextFrame();
    for (const strip of strips) strip.remove();
    await sleep(SPREAD_HOLD);

    // 3 — hineinzoomen: Seite und Artikel wachsen bis an den Fensterrand.
    const enter = book.animate(
      [
        { transform: `translateX(${g.shift}px) scale(${g.spread})` },
        { transform: `translateX(0px) scale(${g.scaleX}, ${g.scaleY})` },
      ],
      { ...ENTER, fill: 'forwards' }
    );
    sceneAnimations.push(...moveScene(rects.open, null, ENTER));
    const fadeEnd = 0.65;
    const leave = [{ opacity: 1 }, { opacity: 0, offset: fadeEnd }, { opacity: 0 }];
    openInside.animate(leave, { ...ENTER, fill: 'forwards' });
    shadow.animate(leave, { ...ENTER, fill: 'forwards' });
    gutter.animate([
      { transform: 'scaleX(1)', opacity: 1 },
      { transform: 'scaleX(0)', opacity: 0, offset: fadeEnd },
      { transform: 'scaleX(0)', opacity: 0 },
    ], { ...ENTER, fill: 'forwards' });
    await done(enter, ENTER);
  } finally {
    link.style.visibility = '';
    // Am Ende steht der Artikel wieder ohne Transform — dieselbe Lage, die
    // die letzte Animation zeigt, also ohne Sprung.
    for (const { el, background } of scene) {
      el.style.backgroundColor = background;
      el.style.transform = '';
      el.style.transformOrigin = '';
      el.style.clipPath = '';
    }
    sceneAnimations.forEach((animation) => animation.cancel());
    paper.remove();
    overlay.remove();
    if (nav?.style.transform) {
      // Die Kopfleiste rutscht herein, sobald man im Artikel steht.
      nav.style.transform = '';
      void done(
        nav.animate(
          [{ transform: 'translateY(calc(-100% - 2px))' }, { transform: 'translateY(0px)' }],
          NAV
        ),
        NAV
      ).then(() => {
        nav.style.transition = '';
      });
    }
  }
}
