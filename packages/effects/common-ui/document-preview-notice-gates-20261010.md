# Notice readability .2 — fresh producer freeze

Scope: common-ui `5.8.5-document-preview.20261010.2` only. FRAME: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload`. Plugins remain the exact previously approved `075c24c65585d90885ffb9928382e742431946ad606b51c42b3dcfe6a0a10ad0` tar; no plugin repack/publication. APP production/package/lock/central/HANDOFF were not edited.

**Stages 1–7 passed; stage 8 NOT RUN by producer. No publish/install. Session53442 exited0; browser/heavy slot released.** Source and artifact freeze recorded in accompanying `document-preview-notice-freeze-20261010.json`. Main/Russell own independent review, stage8 and any later publication/adoption.

## Confirmed defect and forward design correction

The actual APP light palette exposed notice secondary contrast4.177. Merely switching the notice to the existing primary token did not close the nested-provider defect: the preview root was transparent, so dark provider text was painted on a white host.

Preserved initial .2 run `node_modules/.common-ui-preview-gate-e9WkD3`: stages1–6 exit0, stage7 exit1, first root-wide failed, remaining11 not reached. Actual notice background `rgb(255,255,255)` vs provider `rgb(20,20,20)`. Failed tar SHA `d4e6c3aaa3d43b11e6d49342fb9de8d2dd9f5bbc1c1516a1fe1e71ee0e9cef36`; it is not the approved candidate. Failed stages SHA `481624130c09649d3e51c642684df5415e3aab4b54e331cb7da86e9132322fd1`; report `e9WkD3/joint-word-excel-3174f3cc-f0f5-4125-b6a9-b336e2179f47/report.json` SHA `f5c4ef497cf2c5af067e4e170692f740c919b41e7cb8dc3005386e322dbc9f98`. Nothing resumed/overwrote that failed checkpoint.

Bounded actual-tar probe `FRAME/node_modules/.notice-theme-readiness-20261010/probe.mjs` exited0: 181 animation-frame samples spanning2993ms. Provider text changed to dark while root stayed transparent and the opaque background stayed the white framework DialogContent. This is a stable product pairing defect, not animation/timing. Probe SHA `f8696e8872ea9ff264f47ff981c77ac38a41d0f2283f5e7146bf2ddf541efa5e`; report SHA `5b3638a5cacf35f7493cc59840f4aef73e5af1d6766ac4ec641933abee44b7a7`. No additional diagnostic expansion followed.

Authorized minimal production correction relative to .1:
- Notice uses existing local primary text token.
- Preview root uses existing local container-background token, independently of its host.
- Four-token contract, component logic, reader/operation, public API and DOCX sandbox/byte-identical white original are unchanged. No global theme/contrast engine, APP workaround, provider-host darkening or timeout change.

Background pairing tests: valid RED **2fail/5pass** (command chunk `deac4d`, exit1); after the one root-background line GREEN **7/7** (chunk `160a77`, exit0). Earlier valid notice-color RED **2fail/5pass** and GREEN7/7 remain in recorded outputs; raw-CSS import fixture failures were not product RED proof.

Browser checks now require actual notice visible, local root as actual background source, exact primary/background equality and threshold4.5. Paint checks explicitly limit evidence to solid colors with no gradient, filter/backdrop-filter/blend or ancestor-opacity composition **between notice and the root paint source**. They do not claim a general compositor or every arbitrary outer-host effect. Foreground alpha is composed on the tested opaque background. Original opaque/finite arithmetic assertions remain.

## Fresh immutable artifact and receipts

Fresh controller directory: `FRAME/node_modules/.common-ui-preview-gate-CwemkB` (new run from stage1, no failed-checkpoint resume).

| Item | Bytes | SHA256 |
| --- | ---: | --- |
| shennong-common-ui-5.8.5-document-preview.20261010.2.tgz | 92619 | 41a86d6125c2315a64c193cdcb49f927de394032718c13933bd6de89458510e5 |
| common-ui-artifact.json | 18208 | e0ef5cd69e0359c860362791528f84bb1beea838ff059c3586ebd5538015627e |
| joint-browser.json | 228998 | b3b7ab59434c9adcb2a6f051afff074ec09ba0c064e8f3eef1031f03ab31ea1f |
| stages.json (partial through7) | 1669 | 75525e2d2215f44c5d98cbba18511e0be88a954eeb7b9594c7e3115618ce7590 |

Actual case report/traces: `CwemkB/joint-word-excel-5fb0c0e5-d983-402c-9016-20323f3dde04/`.

140 packed files. Compared to published .1 tar36e9, **only** `dist/document-preview/style.css` and `package.json` differ. Preview JS SHA unchanged `a82f43ff399e6ac9a3bbeadbd66f78596fbf339deeb8b959d74e20f635174235`; new preview CSS SHA `cd84ad18a92121ebe80a6b09aa29234dc032be764fe286108690c55d65e8bbfe`. Seven frozen old root/CSS/declaration identities match installed5.8.4 baseline exactly. No hidden root-export expansion.

41 controlled source/tool/config/manifest/changeset files rehashed before and after this run, **0changes**, sorted path→SHA JSON digest `b3c0d1b87d85d01eb3f7e96e1a5b56485bd5aa437562e1459c267e0fecbbcfab`. Complete map is in accompanying evidence. New reports are outside that controlled41 list and are not packed.

Source whole-package type stage1 exit0 is separate from public declaration compatibility: **candidate312 / baseline312 / new0**, `strictZeroDiagnostics:false`, strict:true/skipLibCheck:false. Do not describe312 as0. Existing h32z3Q child exit2 and historical .1 reds are preserved in earlier theme reports, not overwritten. Stage4 retained unplugin-dts PLUGIN_TIMINGS warning; not claimed eliminated. No standalone lint command or APP full-suite run claimed here.

## Actual browser result

**12passed / 0failed / 0skipped**, both `/` and `/design/` actual extracted public-export consumers, target es2015. Each base covers1440×900,1024×768,768×500,390×844,360×740 and maximize/restore1440×900. Both real DOCX and XLSX switch light→dark→light without rereading.

All12 have console0/runtimeerror0/failedrequest0/externalrequest0. Notice root paint-source equality passed on all36 XLSX theme samples; pure solid paint assertions passed. Actual light primary `rgba(50,54,57,.88)` on white: **8.375804839461699**; dark `rgba(255,255,255,.85)` on rgb20: **13.402131056145574**. Header/body and notice all satisfy unchanged≥4.5; light restoration exact. DOCX srcdoc remains byte-identical, actual document body white/rgb34, sandbox unchanged.

Both formats closed resources on all12: operations disposed, payload0, cleanupfailures0, hosts0, frames0, workers0, objectURLs0, canvases0. Native workers/URLs were not created by these two-format fixtures; no claim of terminating a nonexistent worker. Wide lifecycle per base passed existing replace/deactivate/pending-close-reopen/read-failure/budget/unmount checks; active replacement intermediates are not mislabeled terminal-zero. Both-base built asset requests succeeded without HTML fallback. No fake engine, forced click, lowered assertion or console allowlist.

## Executed stages and exact child invocations

Controller session53442 exit0; all7 children exit0. Stage2 **82/82** tools; stage3 **5files33/33** components. Stage8 remains mandatory and not run here. Full actual commands/CWD are also saved in accompanying JSON. The fresh invocation uses `document-preview-gates.mjs --through 7` with the baseline/toolchain/pnpm/plugin receipt/tar paths below.

### Stage 1: common-ui full types

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/vue-tsc/bin/vue-tsc.js' '--noEmit' '-p' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/tsconfig.json'
exit $LASTEXITCODE
```

### Stage 2: fail-stop and artifact gate negatives

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' '--test' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/verify-document-preview.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-gates.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-artifact.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-consumer/fixtures.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-console.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-review.test.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-consumer/theme.test.mjs'
exit $LASTEXITCODE
```

### Stage 3: frozen common-ui preview functions

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/vitest/vitest.mjs' 'run' 'packages/effects/common-ui/src/document-preview/__tests__' '--maxWorkers=1' '--no-file-parallelism'
exit $LASTEXITCODE
```

### Stage 4: independent build and unchanged old artifacts

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/vite/bin/vite.js' 'build' '--config' 'vite.document-preview.config.ts'
exit $LASTEXITCODE
```

### Stage 5: actual common-ui pack

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-pack.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.common-ui-preview-gate-CwemkB' 'C:/install_scaffolding/nodejs/node_modules/pnpm/bin/pnpm.cjs'
exit $LASTEXITCODE
```

### Stage 6: actual tar declarations and frozen baseline SHA

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-artifact.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.common-ui-preview-gate-CwemkB/shennong-common-ui-5.8.5-document-preview.20261010.2.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin/node_modules/.pnpm/@shennong+common-ui@5.8.4-q_8aa2a477440efb4cd49359cb14321150/node_modules/@shennong/common-ui' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.common-ui-preview-gate-CwemkB/common-ui-artifact.json'
exit $LASTEXITCODE
```

### Stage 7: joint same-tar true-engine browser

CWD: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui`; actual exit **0**.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/packages/effects/common-ui/scripts/document-preview-joint-browser.mjs' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.common-ui-preview-gate-CwemkB/common-ui-artifact.json' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.common-ui-preview-gate-CwemkB/shennong-common-ui-5.8.5-document-preview.20261010.2.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.preview-gate-DqfMEH/artifact.json' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload/node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin'
exit $LASTEXITCODE
```

## Handoff

Final lightweight APP governance check: `C:/install_scaffolding/nodejs/node.exe C:/install_scaffolding/nodejs/node_modules/pnpm/bin/pnpm.cjs governance:all` exited **0** (chunk9eb493): 222 rules, 1034 source files, 13 skill contracts, foundation/knowledge/migration/inventory and 33 negative cases passed. This structural gate does not replace independent review, registry adoption or actual APP browser acceptance. No APP files were edited.

Freeze this exact41a86d tar and source map; do not repack it for independent review. Main may run stage8 only against the bound `CwemkB/joint-browser.json` and Russell's independent review receipt. Fresh registry uniqueness must be rechecked before any later explicitly authorized localhost publication; prior .2 E404 log `C:/Users/dell/AppData/Local/npm-cache/_logs/2026-10-09T20_18_07_364Z-debug-0.log` is not future publication authority. Old36e9/075 artifacts and historical reds stay immutable.

