# CSV 批次全包类型门禁补齐

验证日期：2026-10-09。源码工作树：`shennong-frame-image-upload`，分支 `codex/private-image-upload`。

本次仅修改 `packages/utils` 和 `.changeset/strict-csv-type-gate.md`。不修改应用、框架其他包或锁文件，不发布、不更改版本；现有 `5.8.1-csv.20261008.1` 本地归档保持不变。不是新的公共能力批次，也不改变菜单、权限或 CSV 运行合同。

## 根因与修复

- 指定的全包命令复现 9 条错误，退出码 2：菜单元数据为 `unknown`、`authority` 无 `includes`、旧路由 fixture 缺少组件，以及三个可能不存在的数组索引。
- 类型入口 `@shennong-core/typings/vue-router` 实际加载，但其 `vue-router.d.ts` 引用不存在的 `./dist/index.d.mts`。原配置继承的 `skipLibCheck` 隐藏了这个声明文件错误。补充诊断使用 `--skipLibCheck false` 明确报告该缺失；不能据此把整个框架严格声明检查声称通过。
- 生产调用文件、原扩展文件及新的包内扩展均解析到同一个 `vue-router@5.0.6` 文件和完整 Package ID（Vue 3.5.34 / Pinia 3.0.4）；不是模块版本身份不一致。
- `src/vue-router.d.ts` 直接引用已有公开 `@shennong-core/typings` 的 `RouteMeta`，由 utils 自身 tsconfig 加载。没有复制元数据定义、增加 unknown/any 断言、放宽编译选项或要求构建其他包。
- 菜单 fixture 显式使用 `RouteRecordRaw[]` 并补齐组件；权限 fixture 使用固定三项元组并补齐组件/标题。原有权限和菜单结果断言保留，未修改生产生成函数。
- `route-meta.test.ts` 对 authority、图标、排序与徽标类型做编译期断言，防止扩展再次失效；它须与全包类型检查一起执行，单独 Vitest 转译不等于类型门禁。

## 可重复门禁

从应用根运行用户指定命令：

```powershell
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit -p ../.codex-worktrees/shennong-frame-image-upload/packages/utils/tsconfig.json
if ($LASTEXITCODE -ne 0) { throw 'utils 全包类型门禁失败' }
```

完整校验使用包内脚本；参数是已经安装 vue-tsc/Vitest 的工具目录，不是新增源码消费链接：

```powershell
node --test ../.codex-worktrees/shennong-frame-image-upload/packages/utils/scripts/verify-utils.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'utils 验证流程反例失败' }
node ../.codex-worktrees/shennong-frame-image-upload/packages/utils/scripts/verify-utils.mjs .
if ($LASTEXITCODE -ne 0) { throw 'utils 验证失败，禁止后续发布' }
```

该脚本顺序执行全包类型检查、框架配置下的全部 helper 测试、utils tsdown 构建。每一步都检查真实子进程退出码；非零、启动失败或信号终止立即抛错且不执行后续阶段。脚本没有 publish、版本修改或依赖安装步骤。不得在不检查此脚本退出码的 PowerShell 复合命令之后追加发布。

## 实际证据

工具：Node 24.11.1、vue-tsc 3.2.8、TypeScript 6.0.3、Vitest 4.1.5、tsdown 0.21.10。

| 检查 | 结果 |
| --- | --- |
| 用户指定 utils 全包类型命令 | 修复前 9 条错误、exit 2；修复后 0 条错误、exit 0 |
| `node --test .../scripts/verify-utils.test.mjs` | 7 项通过，包括真实子进程 exit 23 后不启动构建；无跳过 |
| 包内 `verify-utils.mjs .` | 全包类型、全部 helper 测试、构建按顺序通过，exit 0 |
| helper 测试 | 7 文件、55 项通过，包含原 CSV 28 项；无失败或跳过 |
| `pnpm --filter @shennong/utils run build`（框架根） | 成功；仅生成 utils 自身 dist |
| 新文件 Oxfmt 与 `git diff --check` | 通过；不声称全框架 lint 通过 |
| 应用 `pnpm governance:all` | 通过，33 个反例均被拒绝；不替代框架运行证据 |

普通沙箱下测试子进程/构建输出曾分别遇到 EPERM/拒绝访问；经工具权限审查重跑通过。创建 scripts 目录的普通 apply_patch 被拒绝后，使用用户指定真实 codex.exe 补丁入口并经审查成功，没有编辑 node_modules 或扩大写集。

将本次构建输出与既有 `.local-packages/shennong-utils-5.8.1-csv.20261008.1.tgz` 只读逐字节比较，两者一致：

- `dist/index.mjs` SHA256：`9286b8757c96b875437f29225d4d7b8922803d882724c7063bf6efbf6029e7e9`
- `dist/index.d.ts` SHA256：`292b11f48bda9f3a680f3118782bfb194d4f761d67270071cea40271e8e3cd87`

因此本次修复没有改变当前 JS、公开 exports 或生成声明，不覆盖已有 registry 版本。后续公共能力仍须单独满足其类型/测试/构建、唯一版本及代表消费者门禁；本证据不代表整个框架、真实 API、浏览器、Docker 或共享发布通过。

## 回退边界

仅回退本次 utils tsconfig、包内类型扩展、两份 fixture、类型测试、验证脚本、本记录和专属 Changeset。保留先前 CSV、会计期间、包版本、helpers 公开导出及所有其他未提交工作；不回退整个工作树、应用依赖或任何锁文件。
