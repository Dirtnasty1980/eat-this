import { describe, expect, it } from 'vitest';
import { resolveDetailHistory } from '../detailHistory';

const state = (over: Partial<Parameters<typeof resolveDetailHistory>[0]> = {}) =>
  resolveDetailHistory({
    view: 'list',
    previous: 'list',
    urlChanged: false,
    pushed: false,
    closedBySearch: false,
    ...over,
  });

describe('resolveDetailHistory', () => {
  it('pushes when a detail opens from the list, so the back gesture closes it', () => {
    expect(state({ view: 'restaurant', urlChanged: true })).toBe('push');
  });

  it('replaces the spot when switching pins', () => {
    // Pager swipes and marker taps: ten spots must not leave ten entries.
    expect(state({ view: 'restaurant', previous: 'restaurant', urlChanged: true, pushed: true })).toBe(
      'replace'
    );
  });

  /* From the home page onto a must-eat (?me=…), its X hands over to the
     restaurant (?r=…). Pushed, because nothing of ours was on the stack yet,
     the X on the restaurant would pop straight back into the must-eat instead
     of going to the list. */
  it('replaces when a deep-linked must-eat hands over to its restaurant', () => {
    expect(state({ view: 'restaurant', previous: 'mustEat', urlChanged: true, pushed: false })).toBe(
      'replace'
    );
  });

  it('leaves a deep-linked URL alone when it already says what is open', () => {
    expect(state({ view: 'restaurant', urlChanged: false })).toBe('none');
  });

  it('pops the entry it pushed when the detail closes', () => {
    // Replacing would keep the dismissed detail in the forward stack, one back
    // press away from re-opening itself.
    expect(state({ pushed: true, urlChanged: true })).toBe('back');
  });

  it('only strips the params when the entry is not ours', () => {
    /* A deep-linked or reloaded ?r= URL belongs to whoever linked here. Going
       back there leaves the map — which is what closing a spot must never do. */
    expect(state({ previous: 'restaurant', urlChanged: true, pushed: false })).toBe('replace');
  });

  it('replaces instead of popping when a search query closed the detail', () => {
    // Popping re-applies the old filter state and would wipe the query in the
    // same moment it brought the list back.
    expect(state({ pushed: true, urlChanged: true, closedBySearch: true })).toBe('replace');
  });

  it('does nothing when the list is showing and the URL already agrees', () => {
    expect(state({ urlChanged: false })).toBe('none');
  });

  it('pushes just one card level above a spot, including a deep-linked spot', () => {
    for (const pushed of [false, true]) {
      expect(state({ previous: 'restaurant', view: 'nestedCard', pushed, urlChanged: true })).toBe('push');
      expect(state({ previous: 'nestedCard', view: 'nestedCard', pushed, urlChanged: true })).toBe('replace');
      expect(state({ previous: 'nestedCard', view: 'restaurant', pushed, urlChanged: true })).toBe('backToSpot');
    }
  });

  it('never traverses again when Back or Forward already reached the destination', () => {
    expect(state({ previous: 'nestedCard', view: 'restaurant', pushed: true })).toBe('none');
    expect(state({ previous: 'restaurant', view: 'nestedCard', pushed: true })).toBe('none');
  });

  it('unwinds only owned entries when dismissing the whole sheet from a card', () => {
    expect(state({ previous: 'nestedCard', pushed: true, urlChanged: true })).toBe('backToList');
    expect(state({ previous: 'nestedCard', pushed: false, urlChanged: true })).toBe('backToSpot');
    expect(state({ previous: 'nestedCard', pushed: true, urlChanged: true, closedBySearch: true })).toBe('replace');
  });
});
