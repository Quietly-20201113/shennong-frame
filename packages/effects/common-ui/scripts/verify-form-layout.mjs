import { readFileSync, statSync } from 'node:fs';

const MAX_FORM_ENTRY_BYTES = 5000;

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const exports = manifest.publishConfig.exports;
for (const target of Object.values(exports['./form-layout'])) statSync(target);
statSync(exports['./form-layout/style.css']);
const bundle = readFileSync(exports['./form-layout'].default, 'utf8');
const declarations = readFileSync(exports['./form-layout'].types, 'utf8');
for (const name of ['ShennongFormGrid', 'ShennongFormGridItem']) {
  if (!bundle.includes(name) || !declarations.includes(name)) throw new Error(`Missing public Form export: ${name}`);
}
for (const file of ['form-grid.vue.d.ts', 'form-grid-item.vue.d.ts', 'types.d.ts']) statSync(`dist/form-layout/${file}`);
if (!bundle.includes("./style.css")) throw new Error('Form entry must load its scoped CSS');
if (/ant-design-vue|api\/|grid-cols|window\.innerWidth/.test(bundle)) throw new Error('Form layout contains an unrelated dependency or viewport policy');
if (statSync(exports['./form-layout'].default).size > MAX_FORM_ENTRY_BYTES) throw new Error('Form entry exceeds 5KB budget');
process.stdout.write('Form public exports, declarations, CSS and dependency budget passed\n');
