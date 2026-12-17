import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

import { verifyDecimalArtifactIdentity } from './decimal-artifact-identity.mjs';

const receiptPath = resolve(process.argv[2]);
const archivePath = resolve(process.argv[3]);
const { packedRoot, sha256 } = verifyDecimalArtifactIdentity(
  receiptPath,
  archivePath,
);
const entry = resolve(packedRoot, 'decimal-artifact-consumer.mjs');
const source = [
  "import BareDecimal from 'decimal.js';",
  'import Decimal from ' +
    JSON.stringify(resolve(packedRoot, 'node_modules/decimal.js/decimal.mjs')) +
    ';',
  'export { calculateDecimal } from ' +
    JSON.stringify(resolve(packedRoot, 'dist/decimal/index.mjs')) +
    ';',
  'export { serializeCsv } from ' +
    JSON.stringify(resolve(packedRoot, 'dist/index.mjs')) +
    ';',
  'export function changeExternalConfiguration() { Decimal.set({ precision: 1, rounding: Decimal.ROUND_DOWN }); }',
  'export function readExternalConfiguration() { return [Decimal.precision, Decimal.rounding]; }',
  'export function isSameExternalEngine() { return Decimal === BareDecimal; }',
].join('\n');
const result = await build({
  root: packedRoot,
  configFile: false,
  logLevel: 'warn',
  plugins: [
    {
      name: 'actual-decimal-tar-consumer',
      resolveId: (id) => (id === entry ? '\0' + entry : undefined),
      load: (id) => (id === '\0' + entry ? source : undefined),
    },
  ],
  build: {
    target: 'es2015',
    write: false,
    lib: { entry, formats: ['es'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
const chunks = bundle.output.filter((output) => output.type === 'chunk');
assert.equal(chunks.length, 1);
assert.ok(!bundle.output.some((output) => output.type === 'asset'));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  const actual = await page.evaluate(async (code) => {
    const module = await import('data:text/javascript;base64,' + code);
    const sameEngine = module.isSameExternalEngine();
    const halfValues = [1.005, 2.675, -1.005, -2.675].map((value) =>
      module.calculateDecimal('multiply', value, 1, 2),
    );
    module.changeExternalConfiguration();
    const afterMutation = module.calculateDecimal('multiply', 2.675, 1, 2);
    const exactDifference = module.calculateDecimal(
      'subtract',
      '123456789012345678901',
      '123456789012345678900',
      0,
    );
    const tinyDivision = module.calculateDecimal(
      'divide',
      '1e-324',
      '1e-324',
      20,
    );
    let rejected = 0;
    for (const input of ['1e-400', '1\n', '0x10', '1'.repeat(257)]) {
      try {
        module.calculateDecimal('multiply', input, 1, 2);
      } catch {
        rejected++;
      }
    }
    const csv = module.serializeCsv([['名称', 0, '=1+1', '-20']]);
    return {
      halfValues,
      sameEngine,
      afterMutation,
      exactDifference,
      tinyDivision,
      rejected,
      csv,
      external: module.readExternalConfiguration(),
      exports: Object.keys(module).sort(),
    };
  }, Buffer.from(chunks[0].code).toString('base64'));
  assert.deepEqual(actual.halfValues, [1.01, 2.68, -1.01, -2.68]);
  assert.equal(
    actual.sameEngine,
    true,
    'Bare and explicit imports must share the engine instance',
  );
  assert.equal(actual.afterMutation, 2.68);
  assert.equal(actual.exactDifference, 1);
  assert.equal(actual.tinyDivision, 1);
  assert.equal(actual.rejected, 4);
  assert.deepEqual(actual.external, [1, 1]);
  assert.ok(actual.exports.includes('serializeCsv'));
  assert.equal(actual.csv, '\uFEFF"名称","0","\'=1+1","-20"');
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  verifyDecimalArtifactIdentity(receiptPath, archivePath);
  console.log(
    JSON.stringify(
      {
        status: 'passed',
        archivePath,
        sha256,
        packedRoot,
        target: 'es2015',
        actual,
        consoleErrors: errors.length,
        httpRequests: requests.length,
        browserBundleBytes: Buffer.byteLength(chunks[0].code),
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
