import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { Binary } from 'mongodb';
// Preserve every field losslessly. Queryable metadata is never packed.
export function pack(value) {
  const raw = Buffer.from(JSON.stringify(value));
  if (raw.length < 1024 || raw.length > 16 * 1024 * 1024) return value;
  const compressed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
  return compressed.length + 64 < raw.length * 0.85
    ? { encoding: 'br-json-v1', bytes: new Binary(compressed) }
    : value;
}
export function unpack(value) {
  if (!value || value.encoding !== 'br-json-v1' || !value.bytes) return value;
  const bytes = Buffer.isBuffer(value.bytes) ? value.bytes : value.bytes.buffer;
  return JSON.parse(brotliDecompressSync(bytes, { maxOutputLength: 16 * 1024 * 1024 }).toString());
}
