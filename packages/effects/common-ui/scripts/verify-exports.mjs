import { readFile } from 'node:fs/promises';

const packageRoot = new URL('../', import.meta.url);
const packageJson = JSON.parse(
  await readFile(new URL('package.json', packageRoot), 'utf8'),
);
const rootBundle = await readFile(
  new URL('dist/index.mjs', packageRoot),
  'utf8',
);
const antBundle = await readFile(
  new URL('dist/antdv.mjs', packageRoot),
  'utf8',
);
const antTypes = await readFile(
  new URL('dist/src/antdv/index.d.ts', packageRoot),
  'utf8',
);

const requiredAntExports = [
  'ShennongColumnSettings',
  'ShennongDataDialogBody',
  'ShennongExportWorkflow',
  'ShennongImageUpload',
  'ShennongOperationOverflow',
  'ShennongQueryToolbar',
  'ShennongReadonlyDetail',
  'ShennongReportPreview',
  'ShennongSigningWorkflow',
  'createShennongDatePresets',
  'normalizeShennongTableSort',
  'useShennongSigningLaunchWorkflow',
];

const requiredAntTypeExports = [
  'ShennongColumnSettingsProps',
  'ShennongDataDialogBodyProps',
  'ShennongExportWorkflowProps',
  'ShennongImageUploadProps',
  'ShennongOperationOverflowProps',
  'ShennongQueryToolbarProps',
  'ShennongReadonlyDetailValue',
  'ShennongReadonlyDetailField',
  'ShennongReadonlyDetailColumn',
  'ShennongReadonlyDetailRow',
  'ShennongReadonlyDetailSection',
  'ShennongReadonlyDetailProps',
  'ShennongReadonlyDetailFieldSlotProps',
  'ShennongReadonlyDetailCellSlotProps',
  'ShennongReadonlyDetailSectionFooterSlotProps',
  'ShennongReadonlyDetailSlots',
  'ShennongReadonlyDetailEmits',
  'ShennongReportPreviewProps',
  'ShennongSigningWorkflowProps',
  'ShennongTableColumnMeta',
];

const rootImportsAntDesignVue =
  /(?:from\s+|import\s*)['"]ant-design-vue['"]/.test(rootBundle);

if (rootImportsAntDesignVue) {
  throw new Error('common-ui root bundle must not import ant-design-vue');
}
if (
  rootBundle.includes('ShennongImageUpload') ||
  rootBundle.includes('pending-image-') ||
  rootBundle.includes('选择图片')
) {
  throw new Error('common-ui root bundle must not export ShennongImageUpload');
}
if (!antBundle.includes('ant-design-vue')) {
  throw new Error('antdv bundle does not contain its ant-design-vue import');
}
for (const exportName of requiredAntExports) {
  if (!antBundle.includes(exportName)) {
    throw new Error(`antdv bundle does not export ${exportName}`);
  }
}
for (const exportName of requiredAntTypeExports) {
  if (!antTypes.includes(exportName)) {
    throw new Error(`antdv declarations do not export ${exportName}`);
  }
}

const publishedAntExport = packageJson.publishConfig?.exports?.['./antdv'];
if (
  publishedAntExport?.default !== './dist/antdv.mjs' ||
  publishedAntExport?.types !== './dist/src/antdv/index.d.ts'
) {
  throw new Error('published ./antdv export does not match built artifacts');
}

process.stdout.write('common-ui optional antdv export verified\n');
