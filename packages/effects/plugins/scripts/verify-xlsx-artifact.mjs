import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { hashXlsxFile, readXlsxRollback } from './xlsx-artifact-identity.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archivePath = process.argv[2] && resolve(process.argv[2]);
const legacyRoot = process.argv[3] && resolve(process.argv[3]);
const receiptPath = process.argv[4] && resolve(process.argv[4]);
assert.ok(receiptPath, 'Pass the controlled artifact receipt path');
assert.ok(
  legacyRoot && existsSync(legacyRoot),
  'Pass the installed rollback package directory',
);
assert.ok(
  archivePath && existsSync(archivePath),
  'Pass an existing packed plugins tarball',
);
const archiveFiles = execFileSync('tar', ['-tf', archivePath], {
  encoding: 'utf8',
})
  .trim()
  .split(/\r?\n/);
assert.ok(
  archiveFiles.every((file) =>
    /^package\/(dist\/|package\.json$|README\.md$|OFFICE\.md$|XLSX\.md$|LICENSE)/.test(
      file,
    ),
  ),
);
assert.ok(
  !archiveFiles.some((file) => /(?:__tests__|\.npmrc|\.env|\.map$)/.test(file)),
);
assert.ok(archiveFiles.includes('package/OFFICE.md'));
const previous = readXlsxRollback(legacyRoot);
const archiveSha256 = hashXlsxFile(archivePath);
const scratchRoot = resolve(dirname(receiptPath), 'artifact');
mkdirSync(scratchRoot);
execFileSync('tar', ['-xf', archivePath, '-C', scratchRoot]);
const packedRoot = resolve(scratchRoot, 'package');
const manifest = JSON.parse(
  readFileSync(resolve(packedRoot, 'package.json'), 'utf8'),
);
assert.equal(manifest.dependencies.docx, '9.8.1');
assert.equal(manifest.dependencies.exceljs, '4.4.0');
assert.equal(manifest.dependencies.fflate, '0.8.2');
assert.equal(manifest.version, '5.7.3-office-xlsx.20261009.2');
assert.deepEqual(
  Object.keys(manifest.exports).sort(),
  Object.keys(previous.exports).sort(),
);
for (const [subpath, contract] of Object.entries(previous.exports))
  assert.deepEqual(
    manifest.exports[subpath],
    contract,
    `Legacy export changed: ${subpath}`,
  );
assert.equal(manifest.main, previous.main);
assert.equal(manifest.types, previous.types);
assert.deepEqual(manifest.sideEffects, previous.sideEffects);
for (const contract of Object.values(manifest.exports))
  for (const target of Object.values(contract)) {
    assert.ok(target.startsWith('./dist/') && !target.includes('..'));
    assert.ok(
      existsSync(resolve(packedRoot, target)),
      `Missing public output: ${target}`,
    );
  }
const rootJavaScript = readFileSync(resolve(packedRoot, manifest.main), 'utf8');
const legacyJavaScript = readFileSync(
  resolve(legacyRoot, 'dist/index.mjs'),
  'utf8',
);
assert.ok(
  rootJavaScript === legacyJavaScript,
  'Root JavaScript and CSS-loading behavior must match the installed rollback package',
);
assert.deepEqual(
  readFileSync(resolve(packedRoot, 'dist/plugins.css')),
  readFileSync(resolve(legacyRoot, 'dist/plugins.css')),
);
assert.ok(
  !/docx|exceljs|fflate|office|generateWordDocument|readXlsxWorkbook/i.test(
    rootJavaScript,
  ),
);
for (const [subpath, contract] of Object.entries(previous.exports))
  if (subpath !== './office')
    assert.deepEqual(
      readFileSync(resolve(packedRoot, contract.types)),
      readFileSync(resolve(legacyRoot, contract.types)),
      `Legacy declaration changed: ${subpath}`,
    );
for (const [subpath, contract] of Object.entries(manifest.exports))
  if (subpath !== './office')
    assert.ok(
      !/office|WordDocument|generateWordDocument|docx/.test(
        readFileSync(resolve(packedRoot, contract.types), 'utf8'),
      ),
    );
const officeJavaScript = readFileSync(
  resolve(packedRoot, manifest.exports['./office'].default),
  'utf8',
);
const officeDeclaration = readFileSync(
  resolve(packedRoot, manifest.exports['./office'].types),
  'utf8',
);
assert.ok(
  !/\.css|@shennong|@tiptap|vue|echarts|vxe-table/.test(officeJavaScript),
);
assert.match(officeJavaScript, /import\(["']docx["']\)/);
assert.match(officeJavaScript, /import\(["']exceljs\/dist\/exceljs\.js["']\)/);
assert.match(officeJavaScript, /import\(["']fflate["']\)/);
assert.ok(
  !/\bimport\b|docx|exceljs|fflate|https?:|signatureUrl|permission|UGroup/.test(
    officeDeclaration,
  ),
);
mkdirSync(resolve(scratchRoot, 'node_modules/@shennong'), { recursive: true });
symlinkSync(
  packedRoot,
  resolve(scratchRoot, 'node_modules/@shennong/plugins'),
  'junction',
);
// This smoke resolves installed engine dependencies only, not framework source.
symlinkSync(
  resolve(packageRoot, 'node_modules'),
  resolve(packedRoot, 'node_modules'),
  'junction',
);
const consumerPath = resolve(scratchRoot, 'public-consumer.ts');
const consumer = `import { generateWordDocument, parseWordImage, type WordImageInput, type WordImageDimensions, type WordDocument, type WordGenerationOptions, type WordBlock, type WordInline, type WordParagraph } from '@shennong/plugins/office';
const inline: WordInline = { type: 'text', text: '中性 0' };
const paragraph: WordParagraph = { type: 'paragraph', children: [inline] };
const block: WordBlock = paragraph;
const document: WordDocument = { title: '中性文档', pages: [{ size: 'A4', orientation: 'landscape', marginsMm: { top: 0, right: 0, bottom: 0, left: 0 }, blocks: [block] }] };
const options: WordGenerationOptions = { signal: new AbortController().signal };
const output: Promise<Blob> = generateWordDocument(document, options);
void output;
const imageInput: WordImageInput = { bytes: new Uint8Array(), format: 'png' };
const dimensions: Promise<WordImageDimensions> = parseWordImage(imageInput, options);
void dimensions;
// @ts-expect-error Engine-specific types must not leak through the public contract.
import type { Document } from '@shennong/plugins/office';
// @ts-expect-error URLs are not a Word image input.
const invalidImage: WordInline = { type: 'image', url: 'https://invalid.test/image' };
import { readXlsxWorkbook, type XlsxCellValue, type XlsxWorkbook, type XlsxReadOptions, type XlsxReadLimits } from '@shennong/plugins/office';
const readerOptions: XlsxReadOptions = { signal: new AbortController().signal, limits: { maxInputBytes: 100 } };
const reading: Promise<XlsxWorkbook> = readXlsxWorkbook(new ArrayBuffer(0), readerOptions);
const zero: XlsxCellValue = 0;
void reading; void zero;
// @ts-expect-error Third-party workbook types must not leak.
import type { Workbook } from '@shennong/plugins/office';
// @ts-expect-error URLs are not workbook inputs.
readXlsxWorkbook('https://invalid.test/book.xlsx');
`;
const options = {
  noEmit: true,
  strict: true,
  skipLibCheck: false,
  types: [],
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
};
const host = ts.createCompilerHost(options);
const readSource = host.getSourceFile.bind(host);
host.fileExists = (
  (original) => (path) =>
    resolve(path) === consumerPath || original(path)
)(host.fileExists.bind(host));
host.getSourceFile = (
  path,
  languageVersion,
  onError,
  shouldCreateNewSourceFile,
) =>
  resolve(path) === consumerPath
    ? ts.createSourceFile(path, consumer, languageVersion)
    : readSource(path, languageVersion, onError, shouldCreateNewSourceFile);
const program = ts.createProgram([consumerPath], options, host);
const diagnostics = ts.getPreEmitDiagnostics(program);
assert.equal(
  diagnostics.length,
  0,
  ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: (path) => path,
    getCurrentDirectory: () => scratchRoot,
    getNewLine: () => '\n',
  }),
);
const office = await import(
  pathToFileURL(resolve(packedRoot, manifest.exports['./office'].default)).href
);
assert.deepEqual(Object.keys(office).sort(), [
  'generateWordDocument',
  'parseWordImage',
  'readXlsxWorkbook',
]);
const blob = await office.generateWordDocument({
  title: 'tar smoke',
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 0, right: 0, bottom: 0, left: 0 },
      blocks: [
        { type: 'paragraph', children: [{ type: 'text', text: '真实DOCX 0' }] },
      ],
    },
  ],
});
assert.equal(
  blob.type,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
);
const output = new Uint8Array(await blob.arrayBuffer());
assert.deepEqual([...output.subarray(0, 4)], [0x50, 0x4b, 3, 4]);
const archive = readFileSync(archivePath);
assert.equal(
  hashXlsxFile(archivePath),
  archiveSha256,
  'Tar changed during artifact validation',
);
const fileHashes = Object.fromEntries(
  archiveFiles
    .filter((file) => !file.endsWith('/'))
    .map((file) => {
      const path = file.slice('package/'.length);
      assert.ok(!path.includes('..') && !path.includes('\\'));
      return [path, hashXlsxFile(resolve(packedRoot, path))];
    }),
);
const receipt = {
  status: 'passed',
  version: manifest.version,
  archivePath,
  packedRoot,
  fileHashes,
  rollbackVersion: previous.version,
  sha256: archiveSha256,
};
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), { flag: 'wx' });
console.log(
  JSON.stringify(
    {
      status: 'passed',
      archivePath,
      scratchRoot,
      files: archiveFiles.length,
      rootJsSha256: hashXlsxFile(resolve(packedRoot, manifest.main)),
      rootCssSha256: hashXlsxFile(resolve(packedRoot, 'dist/plugins.css')),
      publicTypeDiagnostics: diagnostics.length,
      blobBytes: output.length,
      sha256: createHash('sha256').update(archive).digest('hex'),
      shasum: createHash('sha1').update(archive).digest('hex'),
      integrity:
        'sha512-' + createHash('sha512').update(archive).digest('base64'),
    },
    null,
    2,
  ),
);
