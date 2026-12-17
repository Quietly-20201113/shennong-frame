import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const component = await readFile(new URL('dist/src/antdv/readonly-detail/readonly-detail.vue.d.ts', root), 'utf8');
const publicTypes = await readFile(new URL('dist/src/antdv/readonly-detail/types.d.ts', root), 'utf8');
const declarations = await readFile(new URL('dist/src/antdv/index.d.ts', root), 'utf8');
const publicNames = [
  'ShennongReadonlyDetailValue', 'ShennongReadonlyDetailField',
  'ShennongReadonlyDetailColumn', 'ShennongReadonlyDetailRow',
  'ShennongReadonlyDetailSection', 'ShennongReadonlyDetailProps',
  'ShennongReadonlyDetailFieldSlotProps', 'ShennongReadonlyDetailCellSlotProps',
  'ShennongReadonlyDetailSectionFooterSlotProps',
  'ShennongReadonlyDetailSlots', 'ShennongReadonlyDetailEmits',
];
for (const name of publicNames) {
  assert.ok(declarations.includes(name), `Missing public type export: ${name}`);
  assert.ok(publicTypes.includes(name), `Missing public declaration: ${name}`);
}
assert.ok(component.includes('ShennongReadonlyDetailProps'));
assert.ok(component.includes('ShennongReadonlyDetailSlots'));
assert.ok(component.includes('retry: () =>'));
assert.ok(component.includes('onRetry?: (() =>'));
const entry = await readFile(new URL('dist/src/antdv/readonly-detail/index.d.ts', root), 'utf8');
assert.ok(entry.includes('./readonly-detail.vue'));
await stat(new URL('dist/src/antdv/readonly-detail/readonly-detail-table.vue.d.ts', root));
for (const filename of ['dist/antdv.mjs', 'dist/index.mjs']) {
  const code = await readFile(new URL(filename, root), 'utf8');
  const expression = /(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g;
  for (const match of code.matchAll(expression)) await stat(new URL(match[1], new URL(filename, root)));
}
console.log('Readonly detail: 11 public types, component slots/emits and direct build references verified');
