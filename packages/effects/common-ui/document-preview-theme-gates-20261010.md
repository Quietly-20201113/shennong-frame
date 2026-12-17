# Common UI theme candidate — bounded gate evidence

Snapshot: 2026-10-09 19:19:27 UTC / 2026-10-10 03:19:27 +08. Status: BLOCKED before publication. No publish/install/APP write/repack.

## Fixed identities and ownership

- FRAME: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload`.
- APP toolchain: `C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin`.
- New UI candidate: `5.8.5-document-preview.20261010.1`. Fresh npm query returned E404/exit 1, not a successful publication; log `C:/Users/dell/AppData/Local/npm-cache/_logs/2026-10-09T19_03_28_032Z-debug-0.log`. Authentication config was passed by path only, never read/displayed.
- New UI actual tar: `FRAME/node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz`; SHA256 `36e9a98ed108dcefa5a140dd9d2e11dbdd060e6885738206decae7a6e7fee07b`.
- Plugins actual tar: `FRAME/node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz`; SHA256 `075c24c65585d90885ffb9928382e742431946ad606b51c42b3dcfe6a0a10ad0`.
- Old UI ec577 tar remains immutable. No change to plugins, APP, central documents, HANDOFF, public contracts, or historical audit files.

## Preserved red evidence

1. Real ConfigProvider theme tests were initially 5 failures/exit 1. New root variables were absent. The minimal production fix consumes actual `theme.useToken()` in the component, sets four local CSS variables, and pairs XLSX cell foreground/background. DOCX original isolated white paper is unchanged.
2. Initial stage-1 run `FRAME/node_modules/.common-ui-preview-gate-h32z3Q/stages.json` remains failed: full-type child exit **2**, controller exit **1**. The new theme test passed a `string | undefined` attribute to JSON.parse (TS2345). A test-only explicit existence guard fixed that defect; no cast or relaxed compiler option. That run never reached stages 2–6 and was not resumed.
3. First stage-7 attempt `FRAME/node_modules/.common-ui-preview-gate-tGYQrV/joint-word-excel-08e22e8a-8cd6-49eb-8304-4a42ab700a71/report.json` remains failed/exit **1**. Visible `Second` select option was obscured by the modal's table header. Theme assertions for XLSX were not reached. Session 73334 exited; no active process remains.
4. Independent second stage-7 run below remains failed/exit **1**, now on a defect in the gate contrast calculation. It is not proof of a production low-contrast defect.

## Stage 1–6 actual commands/results

Command executable for all stages: `C:/install_scaffolding/nodejs/node.exe`.

Successful controller invocation from FRAME (fresh run, not the failed h32z3Q checkpoint):

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' packages/effects/common-ui/scripts/document-preview-gates.mjs --baseline 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin/node_modules/.pnpm/@shennong+common-ui@5.8.4-q_8aa2a477440efb4cd49359cb14321150/node_modules/@shennong/common-ui' --toolchain 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin' --pnpm-cli 'C:/install_scaffolding/nodejs/node_modules/pnpm/bin/pnpm.cjs' --through 6
```

Actual generated directory: `.common-ui-preview-gate-tGYQrV`; controller exit 0, session 90693 finished. Child commands recorded by the unchanged controller:

| Stage | Command arguments (paths relative to documented cwd) | Actual result |
| --- | --- | --- |
| 1, FRAME | `node_modules/vue-tsc/bin/vue-tsc.js --noEmit -p packages/effects/common-ui/tsconfig.json` | exit 0, full source types |
| 2, common-ui package | `--test scripts/verify-document-preview.test.mjs scripts/document-preview-gates.test.mjs scripts/document-preview-artifact.test.mjs scripts/document-preview-consumer/fixtures.test.mjs scripts/document-preview-console.test.mjs scripts/document-preview-review.test.mjs` | exit 0, 69 passed, 0 failed/skipped |
| 3, FRAME | `node_modules/vitest/vitest.mjs run packages/effects/common-ui/src/document-preview/__tests__ --maxWorkers=1 --no-file-parallelism` | exit 0, 5 files/31 passed |
| 4, common-ui package | `FRAME/node_modules/vite/bin/vite.js build --config vite.document-preview.config.ts` | exit 0; original dts timing warning retained |
| 5, common-ui package | `scripts/document-preview-pack.mjs FRAME/node_modules/.common-ui-preview-gate-tGYQrV C:/install_scaffolding/nodejs/node_modules/pnpm/bin/pnpm.cjs` | exit 0, actual pnpm pack |
| 6, common-ui package | `scripts/document-preview-artifact.mjs <new36e9tar> <baselineabove> <APP> FRAME/node_modules/.common-ui-preview-gate-tGYQrV/common-ui-artifact.json` | exit 0, real extracted tar; all seven old root/CSS/declaration hashes unchanged |

Stage 6 strict declaration evidence is **candidate 312 / installed baseline 312 / new 0**, with `strict: true`, `skipLibCheck: false`, `strictZeroDiagnostics: false`. It is NOT 0 total diagnostics and NOT a strict-zero consumer claim. The new preview declarations introduce none; production whole-package source types at stage 1 are a separate exit-0 layer. Extracted tar has 140 files and neutral declarations count 3. Receipt: `FRAME/node_modules/.common-ui-preview-gate-tGYQrV/common-ui-artifact.json`.

## Authorized fixture-only recovery

Complete historical fixture read: `FRAME/node_modules/.common-ui-preview-console-902f41f7-39af-4a93-813a-783c7b28fc45/joint-word-excel-62f1ffb5-bd38-4fdf-b3bd-2561744a8305/consumer-root/probe.mjs`.

It uses public `useAntdDesignTokens()` and supplies provider tokens. Real hook `packages/effects/hooks/src/use-design-tokens.ts` supplies `zIndexPopupBase: 2000` explicitly to prevent framework modal overlap. New theme fixture had removed this hook and accidentally reverted the popup baseline.

The only recovery delta is in `packages/effects/common-ui/scripts/document-preview-consumer/probe.mjs`: restore the public hook and pass only `token: { zIndexPopupBase: tokens.zIndexPopupBase }`. Other hook colors are intentionally not copied so that the real default/dark algorithms remain under test. No CSS/z-index override in APP or production; no force-click, assertion change, timeout change, or skipped case. `node --check .../probe.mjs` exit 0. New fixture SHA256 `095640ec600e89604f437f3fe525bddf05f078a797a7c1f0047fad11a3236a66`.

## Independent stage 7 actual invocation

Fresh output root was absent before invocation. Failed controller checkpoints were not resumed or rewritten. Command from FRAME:

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' packages/effects/common-ui/scripts/document-preview-joint-browser.mjs 'node_modules/.common-ui-preview-gate-tGYQrV/common-ui-artifact.json' 'node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz' 'node_modules/.preview-gate-DqfMEH/artifact.json' 'node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin' 'node_modules/.common-ui-preview-gate-tGYQrV/joint-word-excel-08e22e8a-8cd6-49eb-8304-4a42ab700a71/report.json' 'node_modules/.common-ui-preview-theme-stage7-20261010-run2'
exit $LASTEXITCODE
```

Actual exit **1**. New report: `FRAME/node_modules/.common-ui-preview-theme-stage7-20261010-run2/joint-word-excel-0fef3837-0233-4d2c-822f-7546b7274142/report.json`; SHA256 `243f85acbac0857fc69bfa6934e25818e78c3de1ec9ed6026821391b367da7ad`. Trace `root-wide.zip` and screenshot `root-wide-failed.png` are retained beside it. Browser/server cleanup completed; no live session.

Same-tar type evidence is explicitly reused with checked identity and exact positive/negative consumer source; report says `recompiled: false`, candidate 312/baseline 312/new 0. Both base consumers were built es2015 from actual extracted tar exports, not FRAME production source.

All-12 status: **0 passed, 1 failed, 11 not reached**. `root-wide` reached actual XLSX second-sheet/date/boolean/formula-cache content and then failed the contrast calculation. `root-medium`, `root-low`, `root-phone`, `root-small-phone`, `root-maximize-restore`, and all six `/design/` counterparts have no completed evidence in this run. Initial root-wide external requests/runtime errors/failed requests/console arrays were all empty; this does not prove the remaining cases. No lifecycle-zero or theme PASS claim for the incomplete run.

## Confirmed tool defect / remaining stop

`scripts/document-preview-consumer/theme.mjs` parses a background into `[red, green, blue, alpha]`, but calls `luminance(base)` with all four channels. The RGB coefficient list has only three entries: at index 3 the weight is undefined, producing NaN. The foreground is already restricted to RGB after alpha composition. Normal samples below both return NaN/exit 0:

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' --input-type=module -e "import { textContrast } from './packages/effects/common-ui/scripts/document-preview-consumer/theme.mjs'; for (const [color, background] of [['rgba(0, 0, 0, 0.88)','rgb(255, 255, 255)'], ['rgba(255, 255, 255, 0.85)','rgb(20, 20, 20)']]) console.log({color,background,contrast:textContrast(color,background)});"
```

Current authorization was specifically fixture-baseline recovery; no contrast helper or assertion was modified after this discovery. Necessary next scoped tool delta is RGB-only background luminance with deterministic mathematical tests (black/white 21, identical 1, alpha composition, normal light/dark finite and >=4.5). Keep the actual browser threshold 4.5, computed provider-token/cell equality, three light/dark/light steps, unchanged DOCX srcdoc, no-reread checks, all12, and strict console/resources. No production/tar change is needed for this arithmetic defect. Stage 8 independent receipt remains NOT RUN. Do not publish/adopt based on stages 1–6.

## Freeze identities after fixture recovery

Fourteen previously scoped file hashes rechecked; only fixture probe differs from the previous pre-stage-7 snapshot. Sorted relative-path hash-object JSON SHA256 is `e97ca9708a1cec2333cfe77ed3d54b5cc4347a3871b88b7f87165f71bd1f8f5c`. Both UI36e9 and plugins075 tar SHA256 remain exact above, rechecked after the red browser attempt. Production JS/CSS identities in tar: preview JS `a82f43ff399e6ac9a3bbeadbd66f78596fbf339deeb8b959d74e20f635174235`; preview CSS `eba189abca666a6c154e86eeb93b8d3cecd54b16498b396828c5cfc168b182d9`. Historic 14-file pre-recovery sorted-object SHA `13236df140b1d685ea0cd1b2006a8f7d7d7e6e37357aab3b07595dc7283bb281` is not overwritten.

This report is new evidence only; historical red/PASS documents remain unchanged. APP full tests/governance and installation are main-owned and were not rerun here. There is no independent lint claim. Current heavy slot is idle; only the bounded failed stage-7 attempt and read-only arithmetic probe ran after the authorized fixture patch.
