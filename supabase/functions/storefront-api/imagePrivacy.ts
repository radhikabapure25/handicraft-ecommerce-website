const EXIF_MARKERS = new Set([0xe1, 0xed, 0xfe]);
const PNG_METADATA_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME', 'iCCP']);
const WEBP_METADATA_CHUNKS = new Set(['EXIF', 'XMP ', 'ICCP']);

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function readBigEndian(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, false);
}

function readLittleEndian(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);
}

function concatenate(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let foundScan = false;

  while (offset < bytes.length) {
    const markerStart = offset;
    if (bytes[offset] !== 0xff) throw new Error('Malformed JPEG marker.');
    while (bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) throw new Error('Truncated JPEG marker.');
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xda) {
      if (offset + 2 > bytes.length) throw new Error('Truncated JPEG scan header.');
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) {
        throw new Error('Invalid JPEG scan header.');
      }
      const scanStart = offset + segmentLength;
      let endMarker = scanStart;
      while (endMarker + 1 < bytes.length && (bytes[endMarker] !== 0xff || bytes[endMarker + 1] !== 0xd9)) {
        endMarker += 1;
      }
      if (endMarker + 1 >= bytes.length) throw new Error('JPEG image has no end marker.');
      parts.push(bytes.subarray(markerStart, endMarker + 2));
      foundScan = true;
      break;
    }

    if (marker === 0xd9) {
      parts.push(bytes.subarray(markerStart, offset), bytes.subarray(offset));
      break;
    }

    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) throw new Error('Truncated JPEG segment.');
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      throw new Error('Invalid JPEG segment length.');
    }
    const segmentEnd = offset + segmentLength;
    if (!EXIF_MARKERS.has(marker)) parts.push(bytes.subarray(markerStart, segmentEnd));
    offset = segmentEnd;
  }

  if (!foundScan) throw new Error('JPEG image has no scan data.');
  return concatenate(parts);
}

function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let foundEnd = false;

  while (offset + 12 <= bytes.length) {
    const length = readBigEndian(bytes, offset);
    const end = offset + 12 + length;
    if (end > bytes.length) throw new Error('Invalid PNG chunk length.');
    const type = ascii(bytes, offset + 4, 4);
    if (!PNG_METADATA_CHUNKS.has(type)) parts.push(bytes.subarray(offset, end));
    offset = end;
    if (type === 'IEND') {
      foundEnd = true;
      break;
    }
  }

  if (!foundEnd || offset !== bytes.length) throw new Error('Malformed PNG image.');
  return concatenate(parts);
}

function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  const riffEnd = readLittleEndian(bytes, 4) + 8;
  if (riffEnd !== bytes.length || ascii(bytes, 12, 4) !== 'VP8X' && ascii(bytes, 12, 4) !== 'VP8 ' && ascii(bytes, 12, 4) !== 'VP8L') {
    throw new Error('Malformed WebP image.');
  }

  const chunks: Uint8Array[] = [];
  let offset = 12;
  let foundImageData = false;
  while (offset + 8 <= riffEnd) {
    const type = ascii(bytes, offset, 4);
    const length = readLittleEndian(bytes, offset + 4);
    const paddedLength = length + (length % 2);
    const end = offset + 8 + paddedLength;
    if (end > riffEnd) throw new Error('Invalid WebP chunk length.');

    if (type === 'VP8X') {
      if (length < 10) throw new Error('Invalid WebP extended header.');
      const header = bytes.slice(offset, end);
      header[8] &= ~0x2c;
      chunks.push(header);
    } else if (!WEBP_METADATA_CHUNKS.has(type)) {
      chunks.push(bytes.subarray(offset, end));
      if (type === 'VP8 ' || type === 'VP8L' || type === 'ANMF') foundImageData = true;
    }
    offset = end;
  }

  if (offset !== riffEnd) throw new Error('Malformed WebP image.');
  const body = concatenate([bytes.subarray(8, 12), ...chunks]);
  const output = new Uint8Array(8 + body.length);
  output.set(bytes.subarray(0, 4), 0);
  new DataView(output.buffer).setUint32(4, output.length - 8, true);
  output.set(body, 8);
  if (!foundImageData) throw new Error('WebP image has no image data.');
  return output;
}

export function stripImageMetadata(bytes: Uint8Array, mimeType: string): Uint8Array {
  if (mimeType === 'image/jpeg') return stripJpegMetadata(bytes);
  if (mimeType === 'image/png') return stripPngMetadata(bytes);
  if (mimeType === 'image/webp') return stripWebpMetadata(bytes);
  throw new Error('Unsupported image type.');
}
