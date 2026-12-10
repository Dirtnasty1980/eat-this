import { expect, it, vi } from 'vitest';
import { readBody } from './readBody';

it('stops a streaming body even when Content-Length understates the actual bytes', async () => {
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(10)); controller.enqueue(new Uint8Array(3)); },
    cancel,
  });
  const req = new Request('https://example.invalid', {
    method: 'POST', body, headers: { 'content-length': '1' }, duplex: 'half',
  } as RequestInit);
  expect(await readBody(req, 12)).toBeNull();
  expect(cancel).toHaveBeenCalledOnce();
});

it('measures UTF-8 bytes and accepts a payload at the limit', async () => {
  const req = () => new Request('https://example.invalid', { method: 'POST', body: 'ä' });
  expect(await readBody(req(), 1)).toBeNull();
  expect(await readBody(req(), 2)).toBe('ä');
});
