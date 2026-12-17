import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJointXlsx } from './fixtures.mjs';

export function verifyWordExcelPlugins(receipt) {
  const manifest = JSON.parse(readFileSync(resolve(receipt.packedRoot, 'package.json'), 'utf8'));
  const keys = Object.keys(manifest.exports);
  assert(keys.includes('./document-preview/docx') && keys.includes('./document-preview/xlsx'));
  assert(!keys.some((key) => /document-preview\/(?:pdf|vite)/.test(key)), 'Deferred PDF/Vite export must not be delivered');
  assert(!Object.keys(receipt.fileHashes).some((path) => /(?:document-preview.*(?:pdf|vite)|pdfjs|\.wasm$|icc|cmaps)/i.test(path)), 'Deferred PDF runtime/asset leaked into actual tar');
  for (const [name, entry] of Object.entries(manifest.exports)) {
    if (!name.startsWith('./document-preview/')) continue;
    assert(entry.types?.startsWith('./dist/') && entry.default?.startsWith('./dist/'));
    assert(existsSync(resolve(receipt.packedRoot, entry.types)) && existsSync(resolve(receipt.packedRoot, entry.default)));
  }
  return manifest;
}

export async function buildConsumer(runRoot, ui, plugins, toolchainRoot, base) {
  const here = dirname(fileURLToPath(import.meta.url));
  const frameworkRoot = resolve(here, '../../../../..');
  const vite = await import(pathToFileURL(resolve(frameworkRoot, 'node_modules/vite/dist/node/index.js')).href);
  const root = resolve(runRoot, base === '/' ? 'consumer-root' : 'consumer-design');
  mkdirSync(resolve(root, 'node_modules'), { recursive: true });
  for (const entry of ['vue', 'ant-design-vue', '@shennong', '@shennong-core', '@vueuse', '@iconify', '@internationalized', 'reka-ui', 'lucide-vue-next']) {
    const dependency = resolve(toolchainRoot, 'node_modules', entry);
    if (existsSync(dependency)) symlinkSync(realpathSync(dependency), resolve(root, 'node_modules', entry), 'junction');
  }
  for (const file of ['probe.mjs', 'resources.mjs', 'parent.css']) copyFileSync(resolve(here, file), resolve(root, file));
  writeFileSync(resolve(root, 'fixture.xlsx'), createJointXlsx(), { flag: 'wx' });
  writeFileSync(resolve(root, 'index.html'), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Word Excel actual-tar consumer</title><div id="app"></div><script type="module" src="./probe.mjs"></script></html>', { flag: 'wx' });
  const uiManifest = JSON.parse(readFileSync(resolve(ui.packedRoot, 'package.json'), 'utf8'));
  const pluginsManifest = verifyWordExcelPlugins(plugins);
  const aliases = [
    ...['./document-preview', '.'].map((key) => ({ find: key === '.' ? /^@shennong\/common-ui$/ : /^@shennong\/common-ui\/document-preview$/, replacement: resolve(ui.packedRoot, uiManifest.exports[key].default) })),
    ...['./document-preview/docx', './document-preview/xlsx', './office'].map((key) => ({ find: new RegExp(`^@shennong/plugins/${key.slice(2)}$`), replacement: resolve(plugins.packedRoot, pluginsManifest.exports[key].default) })),
  ];
  const require = createRequire(resolve(toolchainRoot, 'package.json'));
  const result = await vite.build({ configFile: false, root, base, logLevel: 'warn', resolve: { alias: aliases, dedupe: ['vue', 'ant-design-vue'] }, build: { target: 'es2015', write: false, minify: false } });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) => bundle.output);
  const files = new Map(outputs.map((item) => [base + item.fileName, { bytes: Buffer.from(item.type === 'chunk' ? item.code : item.source), type: item.fileName.endsWith('.js') ? 'text/javascript' : item.fileName.endsWith('.css') ? 'text/css' : 'text/html' }]));
  files.set(base + 'fixture.xlsx', { bytes: createJointXlsx(), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  for (const item of outputs.filter((item) => item.type === 'chunk')) {
    assert(!/pdfjs-dist|document-preview\/pdf|\.wasm\b|node:fs/.test(item.code), 'Deferred PDF/Node runtime in consumer');
    for (const module of Object.keys(item.modules)) assert(!module.replaceAll('\\', '/').includes('/packages/effects/'), `Workspace source, not actual tar: ${module}`);
  }
  assert(require.resolve('vue').includes('node_modules'));
  return { files, root, assetCount: files.size };
}
