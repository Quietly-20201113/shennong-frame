import { inflateRawSync } from 'node:zlib';

// Read the central directory rather than searching compressed bytes for XML.
export async function readWordZip(blob: Blob) {
  const archive = Buffer.from(await blob.arrayBuffer());
  const files = new Map<string, Buffer>();
  const END_SIGNATURE = 0x06054b50;
  const CENTRAL_SIGNATURE = 0x02014b50;
  let endOffset = archive.length - 22;
  while (endOffset >= 0 && archive.readUInt32LE(endOffset) !== END_SIGNATURE)
    endOffset--;
  if (endOffset < 0) throw new Error('Not a ZIP archive');
  let offset = archive.readUInt32LE(endOffset + 16);
  const entryCount = archive.readUInt16LE(endOffset + 10);
  for (let index = 0; index < entryCount; index++) {
    if (archive.readUInt32LE(offset) !== CENTRAL_SIGNATURE)
      throw new Error('Invalid central directory');
    const method = archive.readUInt16LE(offset + 10);
    const size = archive.readUInt32LE(offset + 20);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const localOffset = archive.readUInt32LE(offset + 42);
    const name = archive
      .subarray(offset + 46, offset + 46 + nameLength)
      .toString();
    const start =
      localOffset +
      30 +
      archive.readUInt16LE(localOffset + 26) +
      archive.readUInt16LE(localOffset + 28);
    const compressed = archive.subarray(start, start + size);
    if (method !== 0 && method !== 8)
      throw new Error('Unsupported ZIP compression');
    files.set(name, method === 8 ? inflateRawSync(compressed) : compressed);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
