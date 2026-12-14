export type SpotSection =
  | { kind: 'text'; text: string; short: boolean }
  | { kind: 'tip' }
  | { kind: 'mustEats' };

type Size = { width: number; height: number } | null;
type SpotBlock = SpotSection
  | { kind: 'photo'; index: number }
  | { kind: 'pair'; index: number; ratio: number; between: SpotSection[] };

/**
 * Ein einzelner Satz unter dieser Länge wirkt zwischen großen Bildern wie eine
 * Bildunterschrift; die Seite setzt ihn dann groß in der Markenschrift. Mehrere
 * Sätze bleiben Lesetext, auch wenn sie kurz sind: Groß gesetzt sähen sie aus
 * wie der Insider-Tipp.
 */
const SHORT_TEXT = 170;

/** Abkürzungen, nach deren Punkt kein Satz endet („Nr. 12", „St. Oberholz"). */
const ABBREVIATIONS = new Set([
  'nr',
  'st',
  'str',
  'dr',
  'ca',
  'bzw',
  'inkl',
  'evtl',
  'vgl',
  'z.b',
  'u.a',
  'mo',
  'di',
  'mi',
  'do',
  'fr',
  'sa',
  'so',
]);

/** Sätze eines Absatzes. Ein Punkt beendet einen Satz nur vor einem
 *  Grossbuchstaben oder einem öffnenden Anführungszeichen, und nie nach einer
 *  Abkürzung. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const boundary = /([.!?])\s+(?=[A-ZÄÖÜ„"])/g;
  for (let m = boundary.exec(text); m; m = boundary.exec(text)) {
    const before = text.slice(start, m.index);
    const lastWord = before.split(/\s+/).pop()?.toLowerCase() ?? '';
    if (m[1] === '.' && ABBREVIATIONS.has(lastWord)) continue;
    out.push(text.slice(start, m.index + 1).trim());
    start = m.index + m[0].length;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

// Nur wenn Absätze fehlen, teilen wir den längsten möglichen Absatz an
// einer Satzgrenze. Der Wortlaut bleibt in beiden Layouts derselbe.
function distributeParagraphs(paragraphs: string[], minimum: number) {
  const texts = paragraphs.map(p => p.trim()).filter(Boolean);
  while (texts.length < minimum) {
    let candidate = -1;
    let sentences: string[] = [];
    for (const [i, text] of texts.entries()) {
      if (candidate >= 0 && text.length <= texts[candidate].length) continue;
      const parts = splitSentences(text);
      if (parts.length < 2) continue;
      candidate = i;
      sentences = parts;
    }
    if (candidate < 0) break;
    const half = Math.ceil(sentences.length / 2);
    texts.splice(candidate, 1, sentences.slice(0, half).join(' '), sentences.slice(half).join(' '));
  }
  return texts;
}

function pairRatio(a: Size, b: Size) {
  if (!a || !b || Math.min(a.width, a.height, b.width, b.height) <= 0) return null;
  const ratio = (a.width / a.height) / (b.width / b.height);
  // Bei gleicher Höhe soll jedes Bild mindestens ein Drittel der Reihe einnehmen.
  return ratio >= 0.5 && ratio <= 2 ? ratio : null;
}

/** Das Titelbild steht separat. Auf dem Handy folgt jedes weitere Foto
 * einem Textabschnitt. Auf dem Desktop rückt das zweite Foto eines Paars
 * neben das erste, der Text dazwischen folgt direkt darunter. */
export function buildSpotFlow({
  paragraphs, hasTip, hasMustEats, imageSizes,
}: {
  paragraphs: string[];
  hasTip: boolean;
  hasMustEats: boolean;
  imageSizes: Size[];
}): { blocks: SpotBlock[]; rest: number[] } {
  const texts = distributeParagraphs(paragraphs, imageSizes.length - Number(hasTip));
  const sections: SpotSection[] = texts.map(text => ({
    kind: 'text', text,
    short: text.length < SHORT_TEXT && splitSentences(text).length === 1,
  }));
  if (hasTip) sections.splice(1, 0, { kind: 'tip' });
  if (hasMustEats) sections.splice(2 + Number(hasTip), 0, { kind: 'mustEats' });

  const blocks: SpotBlock[] = [];
  const slots = Math.min(imageSizes.length, sections.length);
  const boundary = (n: number) => Math.floor(n * (sections.length + 1) / (slots + 1));
  let cursor = 0;
  let index = 0;
  while (index < slots) {
    const end = boundary(index + 1);
    blocks.push(...sections.slice(cursor, end));
    cursor = end;
    const ratio = index + 1 < slots ? pairRatio(imageSizes[index], imageSizes[index + 1]) : null;
    if (ratio) {
      cursor = boundary(index + 2);
      blocks.push({ kind: 'pair', index, ratio, between: sections.slice(end, cursor) });
      index += 2;
    } else {
      blocks.push({ kind: 'photo', index });
      index++;
    }
  }
  blocks.push(...sections.slice(cursor));
  // Für sehr kurze Einträge bleiben überzählige Bilder horizontal erreichbar.
  return { blocks, rest: imageSizes.slice(index).map((_, i) => index + i) };
}
