import type { XlsxReadLimits } from './xlsx-types';
import { assertXlsxBudget } from './xlsx-budget';

const END_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const END_BYTES = 22;
const CENTRAL_BYTES = 46;
const LOCAL_BYTES = 30;
const DESCRIPTOR_BYTES = 12;
const MAX_COMMENT_BYTES = 65535;
const ZIP64_EXTRA = 1;
const ZIP64_SENTINEL = 0xffffffff;
const DESCRIPTOR_FLAG = 8;
const UTF8_FLAG = 0x800;
const ALLOWED_FLAGS = UTF8_FLAG | DESCRIPTOR_FLAG | 6;

export type XlsxZipEntry = {
  name: string;
  method: number;
  crc: number;
  compressedBytes: number;
  expandedBytes: number;
  start: number;
  end: number;
};

function assertSpan(bytes: Uint8Array, offset: number, length: number) {
  if (offset < 0 || length < 0 || offset + length > bytes.length)
    throw new TypeError('Truncated ZIP archive');
}

function decodeZipName(bytes: Uint8Array, flags: number) {
  if (!(flags & UTF8_FLAG) && bytes.some((byte) => byte > 0x7f))
    throw new TypeError('Unsupported ZIP filename encoding');
  const name = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parts = name.replace(/\/$/, '').split('/');
  if (
    !name ||
    name.startsWith('/') ||
    /[\\:\u0000]/.test(name) ||
    parts.some((part) => !part || part === '.' || part === '..')
  )
    throw new TypeError('Unsafe ZIP entry name');
  return name;
}

function inspectExtra(view: DataView, offset: number, length: number) {
  const end = offset + length;
  while (offset < end) {
    if (offset + 4 > end) throw new TypeError('Invalid ZIP extra fields');
    if (view.getUint16(offset, true) === ZIP64_EXTRA)
      throw new TypeError('ZIP64 is unsupported');
    offset += 4 + view.getUint16(offset + 2, true);
    if (offset > end) throw new TypeError('Invalid ZIP extra fields');
  }
}

function findEnd(bytes: Uint8Array, view: DataView) {
  for (
    let offset = bytes.length - END_BYTES;
    offset >= Math.max(0, bytes.length - END_BYTES - MAX_COMMENT_BYTES);
    offset--
  ) {
    if (
      view.getUint32(offset, true) === END_SIGNATURE &&
      offset + END_BYTES + view.getUint16(offset + 20, true) === bytes.length
    )
      return offset;
  }
  throw new TypeError('Not a supported ZIP archive');
}

function readLocalEntry(
  bytes: Uint8Array,
  view: DataView,
  central: number,
  directoryStart: number,
): XlsxZipEntry {
  const flags = view.getUint16(central + 8, true);
  const method = view.getUint16(central + 10, true);
  const crc = view.getUint32(central + 16, true);
  const compressedBytes = view.getUint32(central + 20, true);
  const expandedBytes = view.getUint32(central + 24, true);
  const nameLength = view.getUint16(central + 28, true);
  const extraLength = view.getUint16(central + 30, true);
  const local = view.getUint32(central + 42, true);
  if (flags & ~ALLOWED_FLAGS || ![0, 8].includes(method))
    throw new TypeError('Encrypted or unsupported ZIP compression');
  if (
    [compressedBytes, expandedBytes, local].includes(ZIP64_SENTINEL) ||
    view.getUint16(central + 34, true) !== 0
  )
    throw new TypeError('ZIP64 or divided ZIP is unsupported');
  assertSpan(
    bytes,
    central + CENTRAL_BYTES,
    nameLength + extraLength + view.getUint16(central + 32, true),
  );
  inspectExtra(view, central + CENTRAL_BYTES + nameLength, extraLength);
  const nameBytes = bytes.subarray(
    central + CENTRAL_BYTES,
    central + CENTRAL_BYTES + nameLength,
  );
  const name = decodeZipName(nameBytes, flags);
  assertSpan(bytes, local, LOCAL_BYTES);
  if (
    view.getUint32(local, true) !== LOCAL_SIGNATURE ||
    view.getUint16(local + 6, true) !== flags ||
    view.getUint16(local + 8, true) !== method
  )
    throw new TypeError('ZIP local and central headers disagree');
  const localNameLength = view.getUint16(local + 26, true);
  const localExtraLength = view.getUint16(local + 28, true);
  const start = local + LOCAL_BYTES + localNameLength + localExtraLength;
  assertSpan(bytes, local + LOCAL_BYTES, localNameLength + localExtraLength);
  if (
    localNameLength !== nameLength ||
    !nameBytes.every(
      (byte, index) => byte === bytes[local + LOCAL_BYTES + index],
    )
  )
    throw new TypeError('ZIP local and central names disagree');
  inspectExtra(view, local + LOCAL_BYTES + localNameLength, localExtraLength);
  let end = start + compressedBytes;
  assertSpan(bytes, start, compressedBytes);
  const expected = [crc, compressedBytes, expandedBytes];
  if (flags & DESCRIPTOR_FLAG) {
    const localValues = [
      view.getUint32(local + 14, true),
      view.getUint32(local + 18, true),
      view.getUint32(local + 22, true),
    ];
    if (
      localValues.some(
        (value, index) => value !== 0 && value !== expected[index],
      )
    )
      throw new TypeError('ZIP descriptor header disagrees');
    assertSpan(bytes, end, DESCRIPTOR_BYTES);
    if (view.getUint32(end, true) === DESCRIPTOR_SIGNATURE) end += 4;
    assertSpan(bytes, end, DESCRIPTOR_BYTES);
    if (
      expected.some(
        (value, index) => value !== view.getUint32(end + index * 4, true),
      )
    )
      throw new TypeError('Invalid ZIP data descriptor');
    end += DESCRIPTOR_BYTES;
  } else if (
    expected.some(
      (value, index) => value !== view.getUint32(local + 14 + index * 4, true),
    )
  ) {
    throw new TypeError('ZIP sizes or CRC headers disagree');
  }
  if (
    end > directoryStart ||
    (method === 0 && compressedBytes !== expandedBytes)
  )
    throw new TypeError('Invalid ZIP entry extent');
  return {
    name,
    method,
    crc,
    compressedBytes,
    expandedBytes,
    start: local,
    end,
  };
}

export function inspectXlsxZip(bytes: Uint8Array, limits: XlsxReadLimits) {
  if (bytes.length < END_BYTES) throw new TypeError('Not a ZIP archive');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEnd(bytes, view);
  const entryCount = view.getUint16(end + 10, true);
  const directoryBytes = view.getUint32(end + 12, true);
  const directoryStart = view.getUint32(end + 16, true);
  if (
    view.getUint16(end + 4, true) !== 0 ||
    view.getUint16(end + 6, true) !== 0 ||
    entryCount !== view.getUint16(end + 8, true) ||
    entryCount === MAX_COMMENT_BYTES ||
    directoryStart === ZIP64_SENTINEL ||
    directoryBytes === ZIP64_SENTINEL
  )
    throw new TypeError('ZIP64 or divided ZIP is unsupported');
  assertXlsxBudget(entryCount, limits.maxZipEntries, 'ZIP entries');
  if (directoryStart + directoryBytes !== end)
    throw new TypeError('Invalid ZIP directory extent');
  const entries: XlsxZipEntry[] = [];
  const names = new Set<string>();
  let cursor = directoryStart;
  for (let index = 0; index < entryCount; index++) {
    assertSpan(bytes, cursor, CENTRAL_BYTES);
    if (view.getUint32(cursor, true) !== CENTRAL_SIGNATURE)
      throw new TypeError('Invalid ZIP central directory');
    const entry = readLocalEntry(bytes, view, cursor, directoryStart);
    if (names.has(entry.name)) throw new TypeError('Duplicate ZIP entry');
    names.add(entry.name);
    entries.push(entry);
    cursor +=
      CENTRAL_BYTES +
      view.getUint16(cursor + 28, true) +
      view.getUint16(cursor + 30, true) +
      view.getUint16(cursor + 32, true);
  }
  if (cursor !== end) throw new TypeError('Invalid ZIP directory length');
  let localEnd = 0;
  for (const entry of [...entries].sort(
    (left, right) => left.start - right.start,
  )) {
    if (entry.start !== localEnd)
      throw new TypeError('Overlapping or unlisted ZIP entries');
    localEnd = entry.end;
  }
  if (localEnd !== directoryStart) throw new TypeError('Unlisted ZIP content');
  return entries;
}
