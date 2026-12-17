# 只读详情验证与交付

2026-10-15前向补充：用户随后授权仅本地发布和ERP升级，已完成。版本`5.8.7-readonly-detail.20261015.1`在localhost:4873的latest读回通过；原始tgz SHA256未变，ERP154个dist文件与原包一致。新增复验为框架类型/64项组件/公开门禁及ERP类型/60项定向/构建通过；全仓治理有三项既有业务UI阻塞。凭据未失效，已配置至当前用户npm供后续会话使用。本版本未发远程，生命周期VALIDATING；下文为首次交付历史，当前安装记录见ERP `openspec/changes/fix-migrated-detail-field-gaps/local-package-install-20261015.md`。

日期：2026-10-15（Asia/Singapore）。生命周期：IMPLEMENTED；未发布 registry、未在 ERP 安装或采用。

## 范围及事实

- 真实 Git 工作树：`shennong-information-system/.codex-worktrees/shennong-frame-image-upload`，分支 `codex/private-image-upload`，基础 HEAD `00d1e51b2`。该工作树已有大量用户修改，本任务保留全部既有内容，没有新建工作树、切分支、stash、commit 或 push。
- ERP 开始时重新读取 package.json、lockfile 和 node_modules manifest，common-ui 均为 `5.8.6-form-container.20261011.1`。安装公开入口缺少完整通用只读详情能力。主框架 checkout 是 common-ui 5.7.3，未用其覆盖匹配的现有实现。
- 新增 `src/antdv/readonly-detail/` 下组件、局部明细表、完整公开类型、入口和测试；在原 `src/antdv/index.ts` 增加导出，扩展 `scripts/verify-exports.mjs` 并增加 `verify-readonly-detail.mjs`，更新 package.json 的候选版本与构建检查。新增 Changeset、使用说明及独立消费夹具/定向类型配置。
- `form-layout` 与 `data-dialog` 原源码未修改；复用现有内容盒 ResizeObserver、跨度截断及滚动容器。未新增依赖、窗口标题参数、请求/保存/缓存/自动重试或全局逻辑。所有业务规则和接口均留给调用方。

## 已执行

完整命令从框架工作树根目录执行；原始日志、JSON、trace、截图、离线包及 source-identity 位于 `.local-packages/readonly-detail-20261015/`。

| 层级 | 命令 | 结果 |
| --- | --- | --- |
| 组件及兼容 | `pnpm exec vitest run packages/effects/common-ui/src/antdv packages/effects/common-ui/src/form-layout --reporter=json --outputFile=.local-packages/readonly-detail-20261015/unit-delivery.json` | 15 文件、64/64 PASS，0 FAIL/SKIP |
| 源码/公开声明消费 | `pnpm exec vue-tsc --noEmit -p packages/effects/common-ui/tsconfig.readonly-detail.json` | PASS，typecheck-delivery.log；包含从 dist 声明导入所有 11 类型的 Vue 消费示例及对象值类型反例 |
| 定向 lint | `pnpm exec eslint packages/effects/common-ui/src/antdv/readonly-detail packages/effects/common-ui/scripts/readonly-detail-browser packages/effects/common-ui/scripts/verify-readonly-detail.mjs --no-warn-ignored` | PASS，lint-delivery.log |
| 完整包构建/公开门禁 | `pnpm --filter @shennong/common-ui build` | PASS，build-delivery.log；旧 root/antdv/document-preview/form-layout 全部构建，新 11 类型/组件 slots/emits/直接构建引用校验通过 |
| 浏览器夹具构建 | `pnpm exec vite build --config packages/effects/common-ui/scripts/readonly-detail-browser/vite.config.ts` | PASS，实际导入 dist/antdv.mjs；browser-build-delivery.log |
| Chromium | `node packages/effects/common-ui/scripts/readonly-detail-browser/run.mjs` | 13 场景 PASS，控制台 error/warning 0；browser-delivery.log、browser-results.json、browser-final-trace.zip |
| 离线包 | `pnpm --filter @shennong/common-ui pack --pack-destination <框架工作树绝对路径>/.local-packages/readonly-detail-20261015` | PASS，pack.log；156 个归档条目，仅 dist、package.json、LICENSE，无源码 |

组件测试覆盖顺序、0/空串/null/undefined、不同分录、最后一页、切换记录、行减少、pageSize 更新、加载/错误/主动重试、条件插槽回退、深冻结输入、实际运行时 props/emits、长文本转义和 observer 卸载。未因使用图片/附件插槽而把未处理项清空。

浏览器 13 场景覆盖：构建公开入口的 0/空串/多行/插槽回退；同一宽屏里的窄容器与跨度/键盘横滚；2→1→2 内容宽度扩大恢复；655→656px 临界内容盒；23 行第 5 页末行与记录重置；真实页容量选择器；加载/错误隐藏旧内容和 Enter 手动重试；360×640、375×667、390×844、768×800、1440×900、1280×360。每个视口验证内部纵向滚动、页面水平/纵向不溢出、Tab 和 PageDown 可达，保存截图。临时 preview 使用回环地址随机端口并在 finally 关闭，未启动或停止已有长期服务。

原表单独立入口 JS 和 CSS 构建前后 SHA256 完全相同，详见 artifact-manifest.json。最终 antdv 入口 38.26kB、root 127.17kB、form-layout 2.85kB；没有升级任何第三方依赖。未建立其他版本的严格性能基线，不把上述体积当作消费应用分包验证。

## 保留的失败与修正

1. 首次构建被声明门禁拒绝：星号转导出没有让检查器识别组件名。改为显式公开导出，完整构建随后通过，原 build.log 保留。
2. 首次浏览器断言错误地要求 grid-column-end 恒为 span 1；标准 CSS 简写可能将 span 放在 start、end 为 auto。改为同时验证跨度及真实元素边界，未放宽实际布局要求；browser-first.log 保留。
3. 页容量测试的 /10/ 同时命中 10 和 100。按浏览器实际选项文字改为完整匹配，browser-second.log 保留。
4. 截图发现产品缺陷：绝对定位的隐藏 caption 没有局部定位上下文，将 667px 视口的文档撑高至 991px。新增文档高度断言先得到 browser-fourth-red.log，再为表格滚动区域增加 position: relative；完整 13 场景通过、截图复查正常，未更改已有容器。
5. 验包清单首次没有将必要 LICENSE 计入元数据，已纠正允许清单；不允许源码进入包的约束不变。最终 archive 检查通过。

## 产物、来源及回退

- 候选：`@shennong/common-ui@5.8.7-readonly-detail.20261015.1`。
- 离线产物：`.local-packages/readonly-detail-20261015/shennong-common-ui-5.8.7-readonly-detail.20261015.1.tgz`，97938 bytes，SHA256 `6bc437fde9bfbd683e1279683ae4a778c47522a7c1503e67e05779d9fd9f1ecc`。
- 完整公开类型：[types.ts](src/antdv/readonly-detail/types.ts)；可复制的公开导入/业务接入示例：[READONLY-DETAIL.md](READONLY-DETAIL.md)；Changeset：[readable-readonly-details.md](../../../.changeset/readable-readonly-details.md)。
- 本次没有发布任何私库。既有安装来源为 `http://localhost:4873/`。交付时匿名元数据读取被拒绝；使用既有 pnpm 配置读取回退版本又返回 E401，见 registry-read.log。因而当前 registry 的版本可用性、重新安装、完整性读回和 ERP 采用均 UNVERIFIED；没有读取/展示令牌，也没有更改认证配置或启停 registry。
- 回退版本为任务开始核实的 `5.8.6-form-container.20261011.1`，回退须同时恢复 dependencies、pnpm.overrides 与对应 lockfile。ERP 本次未升级，无需执行回退。

## 未执行/适用性

- 本任务是纯框架展示合同；无业务查询、写入、认证、权限、字典、日期/单位转换或旧业务迁移，相关 API/写入/迁移业务验收 N/A。
- 真实 Modal/Drawer 的标题和最大化控件、10 页接入、真实 API/附件/图片服务、真机、其他浏览器、容器及远端部署未验证。最大化/恢复证据仅限本组件随宿主内容宽度变化的行为，不冒充业务弹窗集成。
- 未运行 ERP 全仓治理、类型和测试，也未改 ERP 文件。框架根无 governance:all 脚本，以包级构建/公开门禁、类型、lint、组件、Chromium 及验包报告实际范围；不能称全 monorepo 验收通过。
- 远程发布、registry 安装与消费端采用均未执行。状态仅 IMPLEMENTED，不标为 PUBLISHED/ADOPTED，也不晋级任何业务页 MIG-014 状态。
