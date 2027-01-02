import classes from '@/app/components/MagazineSheet.module.css';
import { BRAND_WORDMARK } from '@/lib/constants';

const STRIPS = 6;
export const COVER_PERSPECTIVE = 4.25; // In Breiten des geschlossenen Hefts.

/** Lokaler Winkel entlang des Umschlags, von 0 am Rücken bis 1 am Rand.
 *  Die freie Kante hebt sich zuerst. Die Wölbung nimmt schon vor der
 *  Hälfte ab, bis das Papier flach auf der anderen Seite liegt. */
export function coverAngle(progress: number, across: number): number {
  const curl = 64 * Math.sin(Math.PI * progress ** 0.7);
  return 180 * progress + curl * across ** 1.35;
}

export function div(className: string) {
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
    strips.forEach((strip, i) => { strip.style.transform = pose[i].transform; });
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
    const radians = angle * Math.PI / 180;
    const dx = Math.cos(radians);
    const dz = Math.sin(radians);
    // Signed direction of this strip on screen. CSS perspective looks
    // from the centre of the book, half a cover width right of the spine.
    const facing = (width * COVER_PERSPECTIVE - z) * dx + (x - width / 2) * dz;
    x += step * dx;
    z += step * dz;
    return { transform, facing };
  });
}
