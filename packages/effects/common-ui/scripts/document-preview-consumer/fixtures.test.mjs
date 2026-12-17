import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { test } from 'node:test';
import { createJointPdf, createJointXlsx, JOINT_VIEWPORTS } from './fixtures.mjs';
import { createResourceLedger } from './resources.mjs';

test('prepared PDF has two pages and byte-accurate xref; actual PDF engine validation remains blocked', () => {
  const bytes = createJointPdf(), text = bytes.toString();
  assert(text.includes('/Count 2')); assert(text.includes('Preview page 1')); assert(text.includes('Preview page 2'));
  const xref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(bytes.subarray(xref, xref + 4).toString(), 'xref');
  const entries = text.slice(xref).split('\n').slice(3, 10);
  for (const [index, entry] of entries.entries()) assert.equal(bytes.subarray(Number(entry.slice(0, 10)), Number(entry.slice(0, 10)) + 7).toString(), `${index + 1} 0 obj`);
});
test('prepared real ZIP contains multi-sheet paging/text-injection fixtures without test parser in runtime', () => {
  const bytes = createJointXlsx(), files = new Map();
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const compressedSize = bytes.readUInt32LE(offset + 18), nameSize = bytes.readUInt16LE(offset + 26), extraSize = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameSize).toString(), start = offset + 30 + nameSize + extraSize;
    const content = inflateRawSync(bytes.subarray(start, start + compressedSize));
    assert.equal(content.length, bytes.readUInt32LE(offset + 22)); files.set(name, content.toString());
    offset = start + compressedSize;
  }
  assert.equal(files.size, 7); assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
  assert.equal((files.get('xl/worksheets/sheet1.xml').match(/<c /g) ?? []).length, 61 * 55);
  assert(files.get('xl/worksheets/sheet1.xml').includes('&lt;img src=&quot;https://invalid.test/leak&quot;&gt;'));
  assert(files.get('xl/worksheets/sheet2.xml').includes('second-sheet'));
  assert(files.get('xl/worksheets/sheet2.xml').includes('<v>25569.5</v>'));
  assert(files.get('xl/worksheets/sheet2.xml').includes('<f>2+2</f><v>4</v>'));
  assert.equal(JOINT_VIEWPORTS.length, 6); assert(JOINT_VIEWPORTS.some(({ width, height }) => width === 768 && height === 500));
});
test('ledger observes real-reader shaped promises without releasing them or converting rejection to success', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { previewNativeCounts: () => ({ workers: 0, urls: 0, canvases: 0 }) };
  const previousDocument = globalThis.document;
  globalThis.document = { querySelectorAll: () => [] };
  try {
    let released = 0;
    const error = new Error('cleanup failed');
    const operation = { result: Promise.resolve({ format: 'docx', html: 'actual-shape', css: '', scopeClass: 'safe', dispose: async () => {} }), dispose: async () => { released++; throw error; } };
    const ledger = createResourceLedger(), observed = ledger.wrapReader(() => operation, 'docx')({});
    await observed.result;
    assert.equal(released, 0);
    await assert.rejects(observed.dispose(), (cause) => cause === error);
    assert.equal(released, 1); const snapshot = ledger.snapshot();
    assert.equal(snapshot.entries[0].disposed, false); assert.equal(snapshot.entries[0].cleanupFailed, true); assert.equal(snapshot.entries[0].payload, 12); assert.equal(snapshot.failures.length, 1);
  } finally { globalThis.window = previousWindow; globalThis.document = previousDocument; }
});
test('synchronous cleanup throw is recorded and rethrown, never counted as released', async () => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  globalThis.window = { previewNativeCounts: () => ({ workers: 0, urls: 0, canvases: 0 }) };
  globalThis.document = { querySelectorAll: () => [] };
  try {
    const error = new Error('sync cleanup'), ledger = createResourceLedger();
    const operation = ledger.wrapReader(() => ({ result: Promise.resolve({ format: 'xlsx', sheets: [{ name: 'retained', rows: [['001']] }], dispose: async () => {} }), dispose: () => { throw error; } }), 'xlsx')({});
    await operation.result;
    assert.throws(operation.dispose, (cause) => cause === error);
    const snapshot = ledger.snapshot();
    assert.equal(snapshot.entries[0].disposed, false); assert.equal(snapshot.entries[0].cleanupFailed, true); assert.equal(snapshot.entries[0].payload, 1); assert.equal(snapshot.failures.length, 1);
  } finally { globalThis.window = previousWindow; globalThis.document = previousDocument; }
});
