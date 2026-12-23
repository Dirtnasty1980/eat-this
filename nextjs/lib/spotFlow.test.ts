import { describe, expect, it } from 'vitest';
import { buildSpotFlow, splitSentences } from './spotFlow';

const build = (paragraphs: string[], imageCount: number, hasTip = false, hasMustEats = false) =>
  buildSpotFlow({ paragraphs, hasTip, hasMustEats, imageSizes: Array.from({ length: imageCount }, () => ({ width: 900, height: 1200 })) });

describe('spot photo rhythm', () => {
  it('places the card after the story opening and before the tip', () => {
    expect(build(['Start', 'Weiter'], 0, true, true).blocks.map(b => b.kind))
      .toEqual(['text', 'mustEats', 'text', 'tip']);
  });
  it('keeps sentences and abbreviations intact', () => {
    expect(splitSentences('Spaccanapoli Nr. 12 backt im St. Oberholz. Weiter geht es.'))
      .toEqual(['Spaccanapoli Nr. 12 backt im St. Oberholz.', 'Weiter geht es.']);
  });
  it('keeps paragraphs intact whenever the story supplies enough sections', () => {
    const text = 'Die Karte deckt den Tag ab. Preislich mittel. Noch ein Satz.';
    expect(build([text], 2, true).blocks).toEqual([
      { kind: 'text', text },
      { kind: 'pair', index: 0, aspect: 0.75, minWidth: 900, between: [{ kind: 'tip' }] },
    ]);
  });
  it('separates shots with intact sentences when paragraphs run short', () => {
    const { blocks, rest } = build(['Ein Satz. Noch ein Satz.'], 2);
    expect(blocks).toEqual([
      { kind: 'text', text: 'Ein Satz.' },
      { kind: 'pair', index: 0, aspect: 0.75, minWidth: 900, between: [{ kind: 'text', text: 'Noch ein Satz.' }] },
    ]);
    expect(rest).toEqual([]);
  });
  it('keeps surplus photos together outside the reading flow when there is no more copy', () => {
    expect(build(['Kurz.'], 5).rest).toEqual([1, 2, 3, 4]);
  });
  it('uses the wider format and smaller source width for a pair and separates incompatible or unknown formats', () => {
    const { blocks } = buildSpotFlow({
      paragraphs: ['A', 'B', 'C', 'D', 'E'], hasTip: false, hasMustEats: false,
      imageSizes: [
        { width: 900, height: 1200 }, { width: 1200, height: 1200 },
        { width: 1600, height: 900 }, { width: 900, height: 1600 }, null,
      ],
    });
    expect(blocks[1]).toMatchObject({ kind: 'pair', index: 0, aspect: 1, minWidth: 900 });
    expect(blocks.filter(b => b.kind === 'photo').map(b => b.index)).toEqual([2, 3, 4]);
  });
  it('keeps single and multi-sentence paragraphs in the same body style', () => {
    expect(build(['Kurz.', 'Noch ein Satz. Und ein zweiter.'], 0).blocks).toEqual([
      { kind: 'text', text: 'Kurz.' },
      { kind: 'text', text: 'Noch ein Satz. Und ein zweiter.' },
    ]);
  });
  it('preserves every photo exactly once, in order, with or without text and special sections', () => {
    for (let images = 0; images <= 12; images++) for (const text of [[], ['Kurz.'], ['Lang '.repeat(400)]]) {
      for (const tip of [false, true]) for (const mustEats of [false, true]) {
        const { blocks, rest } = build(text, images, tip, mustEats);
        const mobile = blocks.flatMap(b => {
          if (b.kind === 'photo') return [b.index];
          if (b.kind === 'pair') return [b.index, ...b.between.map(item => item.kind), b.index + 1];
          return [b.kind];
        });
        for (const [i, block] of mobile.entries()) {
          if (typeof block === 'number') expect(typeof mobile[i - 1]).toBe('string');
        }
        const indices = mobile.filter(item => typeof item === 'number');
        expect([...indices, ...rest]).toEqual(Array.from({ length: images }, (_, i) => i));
        expect(mobile.filter(b => b === 'tip')).toHaveLength(Number(tip));
        expect(mobile.filter(b => b === 'mustEats')).toHaveLength(Number(mustEats));
      }
    }
  });
});
