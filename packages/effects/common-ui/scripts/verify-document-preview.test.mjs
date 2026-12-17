import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { verifyDocumentPreview } from './verify-document-preview.mjs';

async function fixture(action) {
  const directory = await mkdtemp(join(tmpdir(), 'shennong-preview-gate-'));
  const root = pathToFileURL(`${directory}/`);
  const write = async (path, content) => {
    const destination = new URL(path, root);
    await mkdir(new URL('./', destination), { recursive: true });
    await writeFile(destination, content);
  };
  const manifest = {
    exports: { './document-preview': { types: './src/document-preview/index.ts', default: './src/document-preview/index.ts' } },
    publishConfig: { exports: { './document-preview': { types: './dist/document-preview/index.d.ts', default: './dist/document-preview/index.mjs' } } },
  };
  try {
    await write('package.json', JSON.stringify(manifest));
    await write('dist/document-preview/index.mjs', "import './style.css'; import 'ant-design-vue'; export const ShennongDocumentPreview = {};");
    await write('dist/document-preview/style.css', '.sn-document-preview { display:flex }');
    await write('dist/document-preview/index.d.ts', 'export { ShennongDocumentPreview } from "./component";');
    await write('dist/document-preview/types.d.ts', 'export interface ShennongDocumentPreviewProps {} export interface ShennongDocumentPreviewLoaders {}');
    for (const path of ['dist/index.mjs', 'dist/antdv.mjs', 'dist/common-ui.css', 'dist/src/index.d.ts', 'dist/src/antdv/index.d.ts']) await write(path, '/* old artifact */');
    await action({ root, write, manifest });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('accepts the independent entry fixture', () => fixture(async ({ root }) => {
  const result = await verifyDocumentPreview(root);
  assert.equal(result.independentCss, true);
  assert.equal(result.neutralTypes, true);
}));

for (const [name, path, content] of [
  ['missing CSS import', 'dist/document-preview/index.mjs', "import 'ant-design-vue'; export const ShennongDocumentPreview = {};"],
  ['engine imported into UI', 'dist/document-preview/index.mjs', "import './style.css'; import 'ant-design-vue'; import 'pdfjs-dist'; export const ShennongDocumentPreview = {};"],
  ['Node leaked into UI', 'dist/document-preview/index.mjs', "import './style.css'; import 'ant-design-vue'; import 'node:fs'; export const ShennongDocumentPreview = {};"],
  ['DOM leaked into public types', 'dist/document-preview/types.d.ts', 'export interface ShennongDocumentPreviewProps { host: HTMLElement } export interface ShennongDocumentPreviewLoaders {}'],
  ['new CSS leaked into old root', 'dist/index.mjs', "import './document-preview/style.css';"],
  ['preview declared by old antdv', 'dist/src/antdv/index.d.ts', 'export * from "../../document-preview";'],
]) test(`rejects ${name}`, () => fixture(async ({ root, write }) => {
  await write(path, content);
  await assert.rejects(verifyDocumentPreview(root));
}));

test('rejects wrong published map', () => fixture(async ({ root, write, manifest }) => {
  manifest.publishConfig.exports['./document-preview'].default = './dist/index.mjs';
  await write('package.json', JSON.stringify(manifest));
  await assert.rejects(verifyDocumentPreview(root));
}));

test('rejects accidentally published tests', () => fixture(async ({ root }) => {
  await mkdir(new URL('dist/document-preview/__tests__/', root));
  await assert.rejects(verifyDocumentPreview(root));
}));
