import test from 'node:test';
import assert from 'node:assert/strict';
import { stripImageMetadata } from './imagePrivacy.ts';

const encode = (value: string) => new TextEncoder().encode(value);

test('strips JPEG EXIF, IPTC and comment segments before scan data', () => {
  const image = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66,
    0xff, 0xed, 0x00, 0x06, 0x49, 0x50, 0x54, 0x43,
    0xff, 0xda, 0x00, 0x02, 0x01, 0x02, 0xff, 0xd9,
  ]);
  const cleaned = stripImageMetadata(image, 'image/jpeg');

  assert.equal(cleaned[0], 0xff);
  assert.equal(cleaned[1], 0xd8);
  assert.equal(new TextDecoder().decode(cleaned).includes('Exif'), false);
  assert.equal(new TextDecoder().decode(cleaned).includes('IPTC'), false);
});

test('strips PNG text and EXIF chunks while preserving image chunks', () => {
  const chunk = (type: string, value: string) => {
    const data = encode(value);
    const result = new Uint8Array(12 + data.length);
    new DataView(result.buffer).setUint32(0, data.length, false);
    result.set(encode(type), 4);
    result.set(data, 8);
    return result;
  };
  const image = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk('IHDR', 'pixels'),
    ...chunk('eXIf', 'private metadata'),
    ...chunk('tEXt', 'device details'),
    ...chunk('IDAT', 'image data'),
    ...chunk('IEND', ''),
  ]);
  const cleaned = stripImageMetadata(image, 'image/png');
  const text = new TextDecoder().decode(cleaned);

  assert.ok(text.includes('IHDR'));
  assert.ok(text.includes('IDAT'));
  assert.equal(text.includes('eXIf'), false);
  assert.equal(text.includes('tEXt'), false);
});

test('strips WebP EXIF/XMP chunks and clears metadata flags', () => {
  const chunk = (type: string, data: Uint8Array) => {
    const paddedLength = data.length + (data.length % 2);
    const result = new Uint8Array(8 + paddedLength);
    result.set(encode(type), 0);
    new DataView(result.buffer).setUint32(4, data.length, true);
    result.set(data, 8);
    return result;
  };
  const extendedHeader = new Uint8Array(10);
  extendedHeader[0] = 0x2c;
  const imageChunk = chunk('VP8X', extendedHeader);
  const metadataChunk = chunk('EXIF', encode('private metadata'));
  const pixelsChunk = chunk('VP8 ', encode('pixels'));
  const header = new Uint8Array(12);
  header.set(encode('RIFF'), 0);
  header.set(encode('WEBP'), 8);
  const body = new Uint8Array([...imageChunk, ...metadataChunk, ...pixelsChunk]);
  const image = new Uint8Array([...header, ...body]);
  new DataView(image.buffer).setUint32(4, image.length - 8, true);

  const cleaned = stripImageMetadata(image, 'image/webp');
  const text = new TextDecoder().decode(cleaned);

  assert.equal(text.includes('EXIF'), false);
  assert.equal(cleaned[20] & 0x2c, 0);
  assert.equal(new DataView(cleaned.buffer).getUint32(4, true), cleaned.length - 8);
});

test('rejects malformed image chunks instead of storing uncertain bytes', () => {
  assert.throws(() => stripImageMetadata(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg'));
});
