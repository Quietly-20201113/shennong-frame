# Theme contrast tool correction — frozen before stage 7

2026-10-10 +08. Scope: authorized gate arithmetic and its independent tool tests only. No production/APP/package/version/dependency/tar changes. No publish/install/repack. Earlier `document-preview-theme-gates-20261010.md` and all red receipts remain unchanged.

## RED → GREEN

Working directory: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload` (FRAME).

Exact test command:

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' --test packages/effects/common-ui/scripts/document-preview-consumer/theme.test.mjs
exit $LASTEXITCODE
```

1. First sandbox invocation exited 1 with `spawn EPERM` before test execution (tool output 84d022). This is an infrastructure failure, not the arithmetic RED.
2. Identical command with approved elevation ran all 8 tests: **7 failed / 1 passed / 0 skipped**, exit **1** (6a13bf). Opaque/RGBA/transparent-foreground/provider references returned NaN. Background opacity rejection already passed.
3. One line changed only in `scripts/document-preview-consumer/theme.mjs`: luminance starts with `rgb.slice(0, 3)` before normalizing/weighting. Alpha still enters foreground composition only; `base[3] === 1` assertion remains. Threshold 4.5 and all browser assertions are unchanged.
4. Identical elevated command: **8 passed / 0 failed / 0 skipped**, exit **0**, 92.4073 ms (646937). Both tool modules separately passed `node --check` exit 0.

Tests cover opaque black/white=21 both directions; identical opaque=1; explicit RGBA opaque=21; half-transparent black over white=3.976653024912438 and equivalent composed RGB; fully transparent foreground=1; actual light/dark provider values finite and >=4.5; translucent and transparent backgrounds still throw. No catch, lowered threshold, fake provider, test skip, or browser force-click.

Independent arithmetic probe results (not browser computed-style evidence): light **16.558445686376146**, dark **13.402131056145574**, half-transparent black/white **3.976653024912438**, fully transparent foreground **1**. These do not replace the pending same-tar browser assertions.

## Frozen identities

- `scripts/document-preview-consumer/theme.mjs`: SHA256 `20191323dc28ac3511fdffb0acbaf3d75186b22fdffe0190197890bea8a33e48`.
- New `scripts/document-preview-consumer/theme.test.mjs`: SHA256 `784248818eb083eb3b007ef03709e232594711430188004187ca34f27a8f7282`.
- Previously authorized `scripts/document-preview-consumer/probe.mjs`: SHA256 unchanged `095640ec600e89604f437f3fe525bddf05f078a797a7c1f0047fad11a3236a66`; public hook still supplies only zIndexPopupBase=2000, not application color overrides.
- Same new UI tar: `FRAME/node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz`; SHA256 unchanged `36e9a98ed108dcefa5a140dd9d2e11dbdd060e6885738206decae7a6e7fee07b`.
- Same plugins tar: `FRAME/node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz`; SHA256 unchanged `075c24c65585d90885ffb9928382e742431946ad606b51c42b3dcfe6a0a10ad0`.

## Scheduling and remaining gate

During the lightweight RED command, main explicitly deferred starting another heavy stage 7 so Galileo can run a narrow three-file RED/GREEN batch. This worker has started **no new stage-7 process**, no browser, and has **no live session**. Light tool tests completed; the heavy slot is not occupied by this worker. No production full-type/build/unit/governance rerun is claimed for this tool-only correction.

When main returns the slot, run the following independent actual stage 7 in a fresh output directory, not by resuming either failed controller checkpoint. This is a prepared command, **NOT RUN**:

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' packages/effects/common-ui/scripts/document-preview-joint-browser.mjs 'node_modules/.common-ui-preview-gate-tGYQrV/common-ui-artifact.json' 'node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz' 'node_modules/.preview-gate-DqfMEH/artifact.json' 'node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin' 'node_modules/.common-ui-preview-gate-tGYQrV/joint-word-excel-08e22e8a-8cd6-49eb-8304-4a42ab700a71/report.json' 'node_modules/.common-ui-preview-theme-stage7-20261010-run3'
exit $LASTEXITCODE
```

The prior report argument reuses only checked identical 312 candidate / 312 baseline / 0 new declaration diagnostics (`strictZeroDiagnostics: false`), not prior failed browser outcomes. All twelve actual cases, both formats, light/dark/light token and cell-color equality/contrast, original DOCX white isolated document, ordinary sheet click, console/network/missing-resource zero, maximize/restore and lifecycle release assertions still must pass. Stage 8 requires independent review of the same tar and the new complete joint receipt. Until then publication/adoption remains BLOCKED. Do not rewrite old h32z3Q full-type child exit2 or the two stage-7 red runs.
