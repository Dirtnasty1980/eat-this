import { PassThrough, type Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';

/** Storage, teeny-request und node-fetch verbinden drei Pipelines mit derselben
 * HTTP-Antwort. Dabei hängen kurzzeitig 12 error- und 11 close-Listener an ihr.
 * Die Grenze gilt nur für diese Antwort, nicht für den SDK-Stream oder den Prozess. */
export function readStorageFile(file: { createReadStream(): Readable }): Promise<Buffer> {
  const stream = file.createReadStream();
  stream.once('response', (response: unknown) => {
    if (response instanceof PassThrough && response.getMaxListeners() === 10) {
      response.setMaxListeners(12);
    }
  });
  return buffer(stream);
}
