import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { readStorageFile } from './readStorageFile';

describe('readStorageFile', () => {
  it('gibt nur der HTTP-Antwort Platz für die drei Download-Pipelines', async () => {
    const stream = new PassThrough();
    const response = new PassThrough();
    const body = readStorageFile({ createReadStream: () => stream });
    stream.emit('response', response);
    expect(response.getMaxListeners()).toBe(12);
    expect(stream.getMaxListeners()).toBe(10);
    expect(new PassThrough().getMaxListeners()).toBe(10);
    stream.write(Buffer.from([0, 255]));
    stream.end(Buffer.from([128]));
    expect(await body).toEqual(Buffer.from([0, 255, 128]));
  });

  it('behält eigene Limits und reicht auch Fehler nach dem ersten Chunk durch', async () => {
    const stream = new PassThrough();
    const response = new PassThrough().setMaxListeners(20);
    const body = readStorageFile({ createReadStream: () => stream });
    stream.emit('response', response);
    expect(response.getMaxListeners()).toBe(20);
    stream.write('unvollständig');
    const error = Object.assign(new Error('missing'), { code: 404 });
    stream.destroy(error);
    await expect(body).rejects.toBe(error);
  });
});
