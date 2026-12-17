import type { XlsxReadLimits } from './xlsx-types';
import {
  assertXlsxBudget,
  assertXlsxNotAborted,
  yieldXlsxReading,
} from './xlsx-budget';
import { inspectXlsxZip } from './xlsx-zip-directory';

const FEED_BYTES = 1024;
const YIELD_FEEDS = 32;
const CRC_INITIAL = 0xffffffff;
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_BITS = 8;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < BYTE_BITS; bit++)
    value = (value >>> 1) ^ (value & 1 ? CRC_POLYNOMIAL : 0);
  return value >>> 0;
});

export type XlsxInflateMeasurements = {
  largestOutputChunk: number;
  expandedBytes: number;
  feedCount: number;
};

export async function unpackXlsx(
  snapshot: Uint8Array,
  limits: XlsxReadLimits,
  signal?: AbortSignal,
  measurements?: XlsxInflateMeasurements,
) {
  const entries = inspectXlsxZip(snapshot, limits);
  const expected = new Map(entries.map((entry) => [entry.name, entry]));
  const { Unzip, UnzipInflate } = await import('fflate');
  assertXlsxNotAborted(signal);
  const files = new Map<string, Uint8Array>();
  let totalBytes = 0;
  let failure: unknown;
  const started = new Set<string>();
  const inflater = new Unzip((file) => {
    const entry = expected.get(file.name);
    if (!entry || started.has(file.name) || file.compression !== entry.method) {
      failure = new TypeError('ZIP decoder disagrees with directory');
      return;
    }
    started.add(file.name);
    const chunks: Uint8Array[] = [];
    let expandedBytes = 0;
    let crc = CRC_INITIAL;
    file.ondata = (error, chunk, final) => {
      if (failure) return;
      if (error) {
        failure = error;
        return;
      }
      try {
        assertXlsxNotAborted(signal);
        expandedBytes += chunk.length;
        totalBytes += chunk.length;
        if (measurements) {
          measurements.largestOutputChunk = Math.max(
            measurements.largestOutputChunk,
            chunk.length,
          );
          measurements.expandedBytes = totalBytes;
        }
        // fflate allocates before this callback: these are retention, not peak-memory promises.
        assertXlsxBudget(
          expandedBytes,
          limits.maxEntryBytes,
          'entry expansion',
        );
        assertXlsxBudget(
          totalBytes,
          limits.maxUncompressedBytes,
          'total expansion',
        );
        for (const byte of chunk)
          crc = (crc >>> BYTE_BITS) ^ CRC_TABLE[(crc ^ byte) & 0xff]!;
        chunks.push(chunk);
        if (final) {
          if (
            expandedBytes !== entry.expandedBytes ||
            (crc ^ CRC_INITIAL) >>> 0 !== entry.crc
          )
            throw new TypeError('ZIP actual length or CRC mismatch');
          const output = new Uint8Array(expandedBytes);
          let cursor = 0;
          for (const part of chunks) {
            output.set(part, cursor);
            cursor += part.length;
          }
          files.set(file.name, output);
          chunks.length = 0;
        }
      } catch (error) {
        chunks.length = 0;
        failure = error;
      }
    };
    file.start();
  });
  inflater.register(UnzipInflate);
  try {
    for (
      let cursor = 0, feeds = 0;
      cursor < snapshot.length;
      cursor += FEED_BYTES, feeds++
    ) {
      assertXlsxNotAborted(signal);
      if (measurements) measurements.feedCount++;
      inflater.push(
        snapshot.subarray(cursor, cursor + FEED_BYTES),
        cursor + FEED_BYTES >= snapshot.length,
      );
      if (failure) throw failure;
      if (feeds % YIELD_FEEDS === 0) await yieldXlsxReading(signal);
    }
    if (files.size !== entries.length)
      throw new TypeError('Incomplete ZIP decoding');
    assertXlsxNotAborted(signal);
    return files;
  } catch (error) {
    files.clear();
    throw error;
  }
}
