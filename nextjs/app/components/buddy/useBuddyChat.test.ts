// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { loadThread, saveThread } from '@/lib/buddy/thread';
import { limitNotice, parseNdjsonLines, useBuddyChat } from './useBuddyChat';

vi.mock('next-intl', () => ({ useLocale: () => 'de' }));
vi.mock('@/lib/firebase/config', () => ({ auth: { currentUser: null } }));

afterEach(() => {
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.localStorage.clear();
});
import type { BuddyStreamEvent } from '@/lib/buddy/types';

describe('parseNdjsonLines', () => {
  it('parses complete lines and keeps the trailing partial in the remainder', () => {
    const events: BuddyStreamEvent[] = [];
    const rest = parseNdjsonLines(
      '{"type":"text","value":"a"}\n{"type":"done"}\n{"type":"text","val',
      (e) => events.push(e)
    );
    expect(events).toEqual([{ type: 'text', value: 'a' }, { type: 'done' }]);
    expect(rest).toBe('{"type":"text","val');
  });

  it('ignores empty lines', () => {
    const events: BuddyStreamEvent[] = [];
    const rest = parseNdjsonLines('\n{"type":"done"}\n', (e) => events.push(e));
    expect(events).toEqual([{ type: 'done' }]);
    expect(rest).toBe('');
  });
});

describe('limitNotice', () => {
  it('never tells someone at a daily limit to ask again in a moment', () => {
    for (const reason of ['per_day', 'global']) {
      expect(limitNotice(reason, 'de')).not.toMatch(/gleich nochmal/);
      expect(limitNotice(reason, 'de')).toMatch(/morgen/i);
      expect(limitNotice(reason, 'en')).toMatch(/tomorrow/i);
    }
  });

  it('keeps the short "ask again" nudge for the per-minute limit and unknown reasons', () => {
    expect(limitNotice('per_minute', 'de')).toMatch(/gleich nochmal/);
    expect(limitNotice(undefined, 'en')).toMatch(/ask again/);
  });
});


it('sends and reuses a session ID over local HTTP without randomUUID', async () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  const request = vi.fn(async (_url: string, _init: RequestInit) => new Response('{"type":"done"}\n'));
  vi.stubGlobal('fetch', request);
  const { result } = renderHook(useBuddyChat);
  await act(() => result.current.send('Pizza?'));
  await act(() => result.current.send('Und danach?'));
  const ids = request.mock.calls.map(([, init]) => JSON.parse(String(init.body)).sessionId);
  expect(ids[0]).toMatch(/^[a-f0-9]{32}$/);
  expect(ids[1]).toBe(ids[0]);
});

it('keeps cards from every search within one answer, once per slug and in first-seen order', async () => {
  const response = (...lists: string[][]) => new Response(
    lists.map((slugs) => JSON.stringify({
      type: 'spots',
      value: slugs.map((slug) => ({ slug })),
    }) + '\n').join('') + '{"type":"done"}\n'
  );
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(response(['pizza', 'bar'], ['bar', 'cafe'], []))
    .mockResolvedValueOnce(response(['bar'])));
  const { result } = renderHook(useBuddyChat);

  await act(() => result.current.send('Pizza oder Bar?'));
  await act(() => result.current.send('Und danach?'));

  const answers = result.current.messages.filter((m) => m.role === 'assistant');
  expect(answers.map((m) => m.spots?.map((s) => s.slug))).toEqual([
    ['pizza', 'bar', 'cafe'],
    ['bar'],
  ]);
});

it('clears a saved conversation even when an answer is still arriving', async () => {
  const response = Promise.withResolvers<Response>();
  vi.stubGlobal('fetch', vi.fn(() => response.promise));
  saveThread([{ role: 'assistant', content: 'Der alte Tipp.' }]);

  const { result } = renderHook(useBuddyChat);
  let pending: Promise<void>;
  act(() => { pending = result.current.send('Noch ein Tipp?'); });
  expect(result.current.isStreaming).toBe(true);

  act(() => result.current.reset());
  expect(loadThread()).toEqual([]);

  await act(async () => {
    response.resolve(new Response(JSON.stringify({ type: 'error', value: 'buddy_out_of_credit' }) + '\n'));
    await pending;
  });
  expect(result.current.messages).toEqual([]);
  expect(loadThread()).toEqual([]);
});
