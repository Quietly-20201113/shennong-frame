# Decimal implementation checkpoint — 2026-10-09

Status: implementation initial draft; NOT frozen, NOT releasable. No candidate tar exists. No publish, dependency installation, application edit or commit performed.

## Scope / baseline

Real framework: ../.codex-worktrees/shennong-frame-image-upload, branch codex/private-image-upload.
Existing utils baseline: 5.8.1-csv.20261008.1.
Candidate: 5.8.2-decimal.20261009.1.

Fresh authenticated localhost registry read at 09:11:50Z returned E404 for candidate; the rollback version queried with the same userconfig returned its exact version. No credential file was read or changed. Uniqueness must be queried again before any authorized publication.

Registered rollback tar: docker/verdaccio/storage/@shennong/utils/utils-5.8.1-csv.20261008.1.tgz.
SHA256: 761466a8ef2cb3b75e689630e5c0bd4a9110524da6c3585f49544f8eec895b09.
The differently packed .local-packages tar is deliberately not accepted as rollback.

## Implemented

- Only @shennong/utils/decimal is added to source/published exports; root/helper exports and existing root build configuration are untouched.
- Four small production modules: public index/types, construction preflight, isolated clone arithmetic.
- Fixed dependency declaration decimal.js 10.4.3; clone defaults:true, precision20, ROUND_HALF_UP, minE/maxE +/-9e15.
- Original string operands remain intact until calculation; number conversion only checks finite input range. Each operation rounds then returns a finite number; finite signed underflow remains allowed.
- Preflight bounds operation, rounding places, type, complete decimal grammar, 256 characters and explicit exponent magnitude324 before either operand constructor.
- Separate clean:false tsdown Decimal build preserves prior root outputs.
- Existing verify-utils explicitly includes new tests and isolated build; runValidationStages signature/behavior unchanged for Office/reader callers.
- Eight-stage controlled gate: package type / failure negatives / all old-new tests / root build / isolated build / pack once / actual tar declarations-compatibility / same-tar ES2015 Chromium.
- Immutable rollback hash; receipt binds actual tar path/SHA, all extracted file bytes, version and rollback identity. Source/lock/changeset snapshot checked before final successful receipt. No automatic publication or installation.
- Dedicated Changeset affects utils only; global changeset version was not run.

## Actual results

| Check | Actual result |
| --- | --- |
| Initial missing public entry red, 17:15:07 | exit1, one failed suite, zero collected arithmetic tests |
| Pure input preflight | 52 passed |
| Existing seven helpers + preflight, 17:28:37 | 8 files /107 passed,13.43s,exit0 |
| Legacy Node7 + new failure/identity26 | 33 passed,0failed/skip,exit0 |
| All Decimal suites,17:30:44 | 3 load failures,1 passed file/52 passed tests,3.36s,exit1 |
| Controlled eight stages | Stage1 failed with2 TS2307 missing decimal.js; stages2–8 did not run |
| New gate syntax | exit0 |
| Scoped Oxfmt18 files | initial sandbox EPERM; identical escalated check exit0 |
| git diff --check for changed tracked manifest/verifier | exit0 |
| App governance:all | exit0,33 negative cases; structural evidence, not Decimal runtime proof |

The 33 Node checks include each of eight nonzero exits, real first/middle/last subprocess failure, spawn error, signal exit, continuation control, immutable rollback, tar path/SHA/directory/file/rollback mismatches. Synthetic identity fixtures are explicitly not publication artifacts.

## Current blocker / unverified layers

Neither real framework nor app contains an installed decimal.js package. With the explicit no-auto-install instruction, this worker did not install it or modify pnpm-lock.yaml. Main must supply or explicitly authorize the exact framework-only dependency resolution before continuation.

Actual arithmetic, constructor spy, external configuration isolation, public declarations, sequential builds, candidate pack, root byte compatibility and Chromium ES2015 have NOT passed. No tar path/SHA/integrity can truthfully be handed off yet. Browser slot was never occupied.

The empty failed run directory is node_modules/.decimal-gate-u8F3cD; it is not a successful freeze.

After exact dependency resolution, rerun from the beginning using:

    pnpm --filter @shennong/utils run verify:decimal -- C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin

Independent review and explicit main publication authorization remain required even after all eight stages pass. Do not edit application dependencies/models or other frozen packages. Main owns OpenSpec/tasks/HANDOFF/central documentation.

## Hash checkpoint (before this report, not a passed freeze)

Scope snapshot aggregate (sorted absolute path/hash JSON): fab4dc4bed22498feabaf9b6bfceadf870ca2ccfef6c4d746a99e9bdddb3aff4.

- src/decimal/calculate-decimal.ts: feb37bbb5c7aba05ec57a13edfea80e4f3363ba2a9858592d2d69a1f84284397
- src/decimal/input.ts: 82711b35fa01db6a12da90aff444fa2451f13c8afe292e129fdf13a660c60ada
- src/decimal/index.ts: 63395332792940b0a2f3063c49e731c11b4ca33cc5611528718d16981c74a2a7
- src/decimal/types.ts: d6a5eafb69f00f8fadbf57a273c7cd5ab7b09acd121b09e718f480db1df94520
- package.json: 885a3ab0d5c32e44314d39bf97859d923edd7f93e54ed1990c3f7ed9211b1f2b
- tsdown.decimal.config.ts: 6c4cd877e6082249df0584690ef1426853e6c7e0bfa9506fb7d621100ee0bfbd
- pnpm-lock.yaml (not edited by this worker): acc3230c9f28b3e029d53e710f6c285ba6e1773210b0a2570b04678bc3a05aed
- unchanged src/index.ts: 14e66b4ac4b5d6cf09936a5f9ae652a98560b608cc8c0a060d8510df83e5f485
- unchanged src/helpers/index.ts: 43341fb2d0ef77692f01f90fdd8b854d411cc3ecbea02bd3ff2ae0527069e682
- unchanged src/helpers/serialize-csv.ts: ae60fb8bc00d7e81b04f547e9736b68bb3989a66a07fd51cd83ff1532b9fbd42

Heisenberg was sent this partial-stage status via the explicitly authorized thread; no completed freeze was claimed.
