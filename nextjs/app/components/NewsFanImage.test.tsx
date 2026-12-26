import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import NewsFanImage from './NewsFanImage';

const src = 'https://cdn.sanity.io/images/p/d/photo-600x800.png?w=480';
const props = { src, srcSet: src + ' 480w', sizes: '32vw', loading: 'eager' as const, alt: '' };

afterEach(() => vi.unstubAllGlobals());

it('embeds transparent artwork while preserving the original responsive image', async () => {
  const png = await sharp({ create: {
    width: 120, height: 160, channels: 4, background: { r: 100, g: 90, b: 80, alpha: 0.6 },
  } }).png().toBuffer();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(png))));
  const html = renderToStaticMarkup(await NewsFanImage(props));
  const data = html.match(/data:image\/avif;base64,([^"]+)/)?.[1];
  expect(data).toBeTruthy();
  expect(await sharp(Buffer.from(data!, 'base64')).metadata()).toMatchObject({
    width: 120, height: 160, hasAlpha: true,
  });
  expect(html).toContain('srcSet="' + props.srcSet + '"');
  expect(html).toContain('sizes="32vw"');
});

it('keeps the normal image when the CDN is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
  const html = renderToStaticMarkup(await NewsFanImage(props));
  expect(html).not.toContain('<source');
  expect(html).toContain('src="' + src + '"');
  expect(html).toContain('loading="eager"');
});

it('never fetches a source outside the Sanity image CDN', async () => {
  const fetchImage = vi.fn();
  vi.stubGlobal('fetch', fetchImage);
  await NewsFanImage({ src: 'https://cdn.sanity.io.example.org/images/other.jpg' });
  expect(fetchImage).not.toHaveBeenCalled();
});
