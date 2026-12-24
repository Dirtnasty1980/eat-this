// @vitest-environment jsdom
import type { AnchorHTMLAttributes } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import HubMapIntro from './HubMapIntro';

vi.mock('./MapIntentLink', () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each(['de', 'en'] as const)('ships only the %s poster before hydration', locale => {
  const html = renderToString(<HubMapIntro locale={locale} />);
  expect(html).toContain(`map-demo-kitten-deli-bar-basta-${locale}.webp&amp;w=128`);
  expect(html).not.toContain('.mp4');
  expect(html).toContain('preload="none"');
});

function setup(reduce = false) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  let notify: IntersectionObserverCallback;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { notify = callback; }
    observe() {}
    disconnect() {}
  });
  const result = render(<HubMapIntro locale="de" />);
  const show = (intersectionRatio: number) => act(() => {
    notify([{ intersectionRatio } as IntersectionObserverEntry], {} as IntersectionObserver);
  });
  return { ...result, play, pause, show, video: result.container.querySelector('video')! };
}

it('loads in view, pauses offscreen and respects a manual pause on return', () => {
  const { video, play, pause, show, getByRole } = setup();
  show(.15);
  expect(video.hasAttribute('src')).toBe(false);
  show(.5);
  expect(video.src).toContain('map-demo-kitten-deli-bar-basta-de.mp4');
  expect(play).toHaveBeenCalledOnce();
  pause.mockClear();
  show(0);
  expect(pause).toHaveBeenCalledOnce();
  show(1);
  fireEvent.playing(video);
  fireEvent.click(getByRole('button', { name: 'Video pausieren' }));
  show(0);
  show(1);
  expect(play).toHaveBeenCalledTimes(2);
});

it('waits for a click with reduced motion and keeps the map usable on error', () => {
  const { video, play, show, getByRole, queryByRole } = setup(true);
  show(1);
  expect(video.hasAttribute('src')).toBe(false);
  fireEvent.click(getByRole('button', { name: 'Video abspielen' }));
  expect(play).toHaveBeenCalledOnce();
  fireEvent.error(video);
  expect(queryByRole('button')).toBeNull();
  expect(getByRole('link', { name: 'Food Map öffnen' }).getAttribute('href')).toBe('/map');
});

it('keeps the map over the player until a frame is presented, including after a cancelled start', () => {
  const { video, show, container } = setup();
  const poster = container.querySelector('video + img')!;
  const reveal: Array<() => void> = [];
  video.requestVideoFrameCallback = vi.fn(callback => {
    reveal.push(() => callback(0, {} as VideoFrameCallbackMetadata));
    return reveal.length;
  });
  video.cancelVideoFrameCallback = vi.fn();
  show(1);
  fireEvent.playing(video);
  expect(poster.hasAttribute('hidden')).toBe(false);
  fireEvent.pause(video);
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
  fireEvent.playing(video);
  act(() => reveal[1]());
  expect(poster.hasAttribute('hidden')).toBe(true);
  fireEvent.pause(video);
  expect(poster.hasAttribute('hidden')).toBe(true);
  fireEvent.error(video);
  expect(poster.hasAttribute('hidden')).toBe(false);
});
