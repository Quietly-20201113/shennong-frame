import assert from 'node:assert/strict';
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

import {
  DECIMAL_VERSION,
  hashDecimalFile,
  readDecimalArchive,
  readDecimalRollback,
  verifyDecimalArtifactIdentity,
} from './decimal-artifact-identity.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const archivePath = resolve(process.argv[2]);
const rollbackTar = resolve(process.argv[3]);
const receiptPath = resolve(process.argv[4]);
const archiveSha256 = hashDecimalFile(archivePath);
const entries = readDecimalArchive(archivePath);
const { entries: previousEntries, manifest: previous } =
  readDecimalRollback(rollbackTar);
const scratchRoot = resolve(dirname(receiptPath), 'artifact');
assert.ok(
  !existsSync(scratchRoot),
  'Use a fresh controlled artifact directory',
);
const packedRoot = resolve(scratchRoot, 'package');
for (const [name, bytes] of entries) {
  const path = resolve(scratchRoot, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes, { flag: 'wx' });
}
const manifest = JSON.parse(entries.get('package/package.json').toString());
assert.equal(manifest.name, '@shennong/utils');
assert.equal(manifest.version, DECIMAL_VERSION);
assert.equal(manifest.dependencies['decimal.js'], '10.4.3');
assert.deepEqual(Object.keys(manifest.exports).sort(), ['.', './decimal']);
assert.deepEqual(manifest.exports['.'], previous.exports['.']);
assert.deepEqual(manifest.exports['./decimal'], {
  types: './dist/decimal/index.d.ts',
  default: './dist/decimal/index.mjs',
});
for (const key of ['main', 'module', 'types', 'sideEffects'])
  assert.deepEqual(manifest[key], previous[key]);
const { 'decimal.js': engine, ...remainingDependencies } =
  manifest.dependencies;
assert.equal(engine, '10.4.3');
assert.deepEqual(remainingDependencies, previous.dependencies);
assert.ok(entries.has('package/DECIMAL.md'));
assert.ok(
  ![...entries.keys()].some((name) =>
    /__tests__|\.npmrc|\.env|\.map$|src\/|scripts\//.test(name),
  ),
);
for (const target of ['dist/index.mjs', 'dist/index.d.ts']) {
  assert.deepEqual(
    entries.get('package/' + target),
    previousEntries.get('package/' + target),
    'Old root output must remain byte-identical',
  );
  assert.ok(
    !/decimal|calculateDecimal|DecimalOperation/i.test(
      entries.get('package/' + target).toString(),
    ),
  );
}
const declaration = entries.get('package/dist/decimal/index.d.ts').toString();
assert.ok(
  !/from\s+['"]|decimal\.js|\bDecimal\b|https?:|RecordModel|ImmRecord/.test(
    declaration,
  ),
);
assert.match(declaration, /calculateDecimal/);
assert.match(declaration, /DecimalOperation/);
const JavaScript = entries.get('package/dist/decimal/index.mjs').toString();
assert.ok(!/vue|@shennong|\.css|record-model|immrecords/.test(JavaScript));
assert.match(JavaScript, /from ["']decimal\.js["']/);
const dependencyManifest = JSON.parse(
  readFileSync(
    resolve(packageRoot, 'node_modules/decimal.js/package.json'),
    'utf8',
  ),
);
assert.equal(dependencyManifest.version, '10.4.3');
mkdirSync(resolve(scratchRoot, 'node_modules/@shennong'), { recursive: true });
symlinkSync(
  packedRoot,
  resolve(scratchRoot, 'node_modules/@shennong/utils'),
  'junction',
);
symlinkSync(
  resolve(packageRoot, 'node_modules'),
  resolve(packedRoot, 'node_modules'),
  'junction',
);

const consumerPath = resolve(scratchRoot, 'public-consumer.ts');
const consumer = [
  "import { calculateDecimal, type DecimalOperation, type DecimalOperand } from '@shennong/utils/decimal';",
  "const operation: DecimalOperation = 'multiply';",
  "const left: DecimalOperand = '1.005';",
  'const output: number = calculateDecimal(operation, left, 1, 2); void output;',
  '// @ts-expect-error Addition is not supported.',
  "calculateDecimal('add', 1, 2, 2);",
  '// @ts-expect-error Arbitrary engine configuration is not a public operand.',
  "calculateDecimal('multiply', { precision: 20 }, 1, 2);",
  '// @ts-expect-error No third-party engine constructor is public.',
  "import { Decimal } from '@shennong/utils/decimal';",
].join('\n');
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
const originalGetSource = host.getSourceFile.bind(host);
const originalFileExists = host.fileExists.bind(host);
host.fileExists = (path) =>
  resolve(path) === consumerPath || originalFileExists(path);
host.getSourceFile = (path, ...args) =>
  resolve(path) === consumerPath
    ? ts.createSourceFile(path, consumer, args[0])
    : originalGetSource(path, ...args);
const diagnostics = ts.getPreEmitDiagnostics(
  ts.createProgram([consumerPath], options, host),
);
assert.equal(
  diagnostics.length,
  0,
  ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: (path) => path,
    getCurrentDirectory: () => scratchRoot,
    getNewLine: () => '\n',
  }),
);
const imported = await import(
  pathToFileURL(resolve(packedRoot, 'dist/decimal/index.mjs')).href
);
assert.deepEqual(Object.keys(imported), ['calculateDecimal']);
assert.equal(imported.calculateDecimal('multiply', 1.005, 1, 2), 1.01);
assert.equal(
  imported.calculateDecimal(
    'subtract',
    '123456789012345678901',
    '123456789012345678900',
    0,
  ),
  1,
);
assert.equal(hashDecimalFile(archivePath), archiveSha256);
const receipt = {
  status: 'passed',
  version: manifest.version,
  archivePath,
  packedRoot,
  rollbackVersion: previous.version,
  rollbackSha256: hashDecimalFile(rollbackTar),
  sha256: archiveSha256,
  shasum: createHash('sha1').update(readFileSync(archivePath)).digest('hex'),
  integrity:
    'sha512-' +
    createHash('sha512').update(readFileSync(archivePath)).digest('base64'),
  fileHashes: Object.fromEntries(
    [...entries.keys()].map((name) => [
      name.slice(8),
      hashDecimalFile(resolve(scratchRoot, name)),
    ]),
  ),
  publicTypeDiagnostics: diagnostics.length,
};
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), { flag: 'wx' });
verifyDecimalArtifactIdentity(receiptPath, archivePath);
console.log(JSON.stringify(receipt, null, 2));
