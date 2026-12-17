# Theme producer freeze — actual same-tar stage 7 PASS

Frozen snapshot: 2026-10-09 19:30:38 UTC / 2026-10-10 03:30:38 +08. No publish/install/APP dependency write/repack. Main owns stage 8, subsequent publication and application installation. Browser/heavy slot released; session **76399 exited 0**, no live process.

FRAME: `C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload`.

## Actual invocation and exact receipt

Working directory FRAME. Fresh run3 directory was absent before invocation; neither failed checkpoint was resumed or edited.

```powershell
& 'C:/install_scaffolding/nodejs/node.exe' packages/effects/common-ui/scripts/document-preview-joint-browser.mjs 'node_modules/.common-ui-preview-gate-tGYQrV/common-ui-artifact.json' 'node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz' 'node_modules/.preview-gate-DqfMEH/artifact.json' 'node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz' 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin' 'node_modules/.common-ui-preview-gate-tGYQrV/joint-word-excel-08e22e8a-8cd6-49eb-8304-4a42ab700a71/report.json' 'node_modules/.common-ui-preview-theme-stage7-20261010-run3'
exit $LASTEXITCODE
```

Actual command exit **0** (session76399, final output8551a8); **12 passed / 0 failed / 0 skipped**. Exact joint receipt:

`FRAME/node_modules/.common-ui-preview-theme-stage7-20261010-run3/joint-browser.json`

SHA256 **`a67c6f123c13d13e73d76ab4b527171aef7e543c7ec698bae48c8a50fc48e017`**.

Per-case report/traces:

`FRAME/node_modules/.common-ui-preview-theme-stage7-20261010-run3/joint-word-excel-0e9a4543-a2a4-4370-bb72-947a0c78d5b5/`

Root and /design/ consumers built from actual extracted public exports with es2015; FRAME production modules are explicitly rejected by the gate. No fake engine/forced click/longer timeout/lowered contrast or console allow-list was introduced.

## All twelve actual viewports

Each entry tests real DOCX and XLSX; both formats switch light → dark → light without rereading their binary.

| Viewport | Dimensions | `/` | `/design/` |
| --- | --- | --- | --- |
| wide | 1440 × 900 | PASS | PASS |
| medium | 1024 × 768 | PASS | PASS |
| low | 768 × 500 | PASS | PASS |
| phone | 390 × 844 | PASS | PASS |
| small-phone | 360 × 740 | PASS | PASS |
| maximize-restore | 1440 × 900, maximize then restore | PASS | PASS |

All12 console messages/runtime errors/failed requests/external requests: **0**. Both base static resource paths passed; no missing-resource/HTML fallback. Both formats' close snapshots have all operations disposed, payload0, no cleanup failure, hosts0, frames0, workers0, objectURLs0, canvases0. Wide lifecycle on each base covers replace, deactivate, pending-close/reopen, both-format budget restoration/read-failure retry, and unmount. Replace/reopen intermediate snapshots legitimately contain the newly active handle; do not call those intermediate states zero. Deactivate/closed/terminal unmount resources are zero. Native workers/URLs were not created in these two-format fixtures; this is no-leak evidence, not a claim that creation-and-termination of nonexistent workers was exercised.

## Actual computed theme measurements

All12 XLSX cases verify real provider tokens against every mounted header/body cell (10 cells on the verified second sheet), not hardcoded snapshot strings:

| Theme | Computed foreground | Computed background | Computed border | Minimum measured contrast |
| --- | --- | --- | --- | --- |
| light | rgba(0, 0, 0, 0.88) | rgb(255, 255, 255) | rgb(217, 217, 217) | **16.558445686376146** |
| dark | rgba(255, 255, 255, 0.85) | rgb(20, 20, 20) | rgb(66, 66, 66) | **13.402131056145574** |
| back to light | same initial light tokens | same initial light background | same initial light border | **16.558445686376146** |

Threshold remains **4.5**; opaque background assertion remains. Four local variables must change on dark switch and restore exactly. DOCX srcdoc is byte-identical across all theme switches, with sandbox unchanged and actual document body white/rgb34; application theme is not injected into its original paper. Each format's download emits once and child cannot introduce another fullscreen owner. Real sheet click, paging, text escaping, UTC date/boolean/formula cache checks pass.

## Layered result and preserved red

- Source whole-package stage1 exit0 is separate from published declaration compatibility.
- Stage2: 69 tool/gate tests passed; stage3: 5 files/31 component tests passed; stage4 independent build exit0; stage5 real pack exit0; stage6 real-tar baseline checks exit0. Details/commands are in the existing `document-preview-theme-gates-20261010.md`.
- Actual published public declarations remain **candidate312 / installed baseline312 / new0**, **strictZeroDiagnostics:false**, strict:true/skipLibCheck:false. Stage7 reuses verified identical tar/public-source type evidence (`recompiled:false`), not prior failed browser outcomes. Never report 312 total as zero.
- Preserve h32z3Q source-type child exit2/controller exit1, first stage7 dropdown-overlap red and run2 NaN-tool red unchanged. Arithmetic new tests: actual RED7fail/1pass → GREEN8pass, described in `document-preview-theme-arithmetic-20261010.md`. Initial sandbox EPERM was not a RED test result.
- Recovery since stage6 only modifies tools: public popup baseline restored via hook token2000, and luminance now uses only three RGB channels; alpha composition/opaque contract and threshold remain. No production change after pack.
- `tGYQrV/stages.json` intentionally remains failed at its old stage7 attempt. This fresh actual stage7 receipt supplements stages1–6; it does not overwrite a failed checkpoint or claim complete eight-stage approval. **Stage8 NOT RUN by producer**; independent Russell receipt/main validation still required. No registry/application/Docker/remote/deployment PASS claim.

## Immutable artifacts and source freeze

- UI candidate `5.8.5-document-preview.20261010.1`, tar `FRAME/node_modules/.common-ui-preview-gate-tGYQrV/shennong-common-ui-5.8.5-document-preview.20261010.1.tgz`, SHA256 **`36e9a98ed108dcefa5a140dd9d2e11dbdd060e6885738206decae7a6e7fee07b`**.
- Plugins unchanged tar `FRAME/node_modules/.preview-gate-DqfMEH/shennong-plugins-5.7.4-document-preview.20261009.1.tgz`, SHA256 **`075c24c65585d90885ffb9928382e742431946ad606b51c42b3dcfe6a0a10ad0`**. Do not republish/repack it.
- Seven old UI root/CSS/declaration hashes remain identical; actual tar receipt contains all140 file hashes. Preview JS SHA `a82f43ff399e6ac9a3bbeadbd66f78596fbf339deeb8b959d74e20f635174235`; preview CSS SHA `eba189abca666a6c154e86eeb93b8d3cecd54b16498b396828c5cfc168b182d9`.
- Fifteen scoped source/tool/manifest/changeset file hashes rechecked after stage7; sorted relative-path→SHA object JSON SHA256 **`33348184aa3f5cb4f0a16f8944a186decb680923ae6a318dc83a09d7195d8674`**. The prior14 list is retained in prior evidence; the sole added file is `scripts/document-preview-consumer/theme.test.mjs`.
- Production component SHA `e8248d3c9a79f7e7556c937e85651f1d80b7248429d726a3175606e2f40b27b0`; production CSS `f636820323e2421e1575cfcf4a3ac9ddf9b53642068ef654d5d21245173e04f6` unchanged since stage1–6.
- Tool SHA: probe `095640ec600e89604f437f3fe525bddf05f078a797a7c1f0047fad11a3236a66`; theme `20191323dc28ac3511fdffb0acbaf3d75186b22fdffe0190197890bea8a33e48`; new tool test `784248818eb083eb3b007ef03709e232594711430188004187ca34f27a8f7282`.

Main confirmed Russell has been notified of exact run3 path. This producer now freezes all scoped files; main owns stage8/publication/application install. No APP/central/HANDOFF file was edited. All historical evidence preserved.
