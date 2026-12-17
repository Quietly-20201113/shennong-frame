# common-ui 门禁有限交接快照（2026-10-09）

状态：**BLOCKED，未发布、未安装、未启动浏览器**。本快照仅记本人 gate/夹具；main 拥有中央状态。规范源是应用 OpenSpec `add-private-document-preview/design.md`，不是本报告。

## 已执行与历史

- 四个 gate/夹具文件的 Node 窄测试最终 **40/40**，零 skip、零 todo，退出 0，1195.31ms。首轮沙箱 Node 子进程 EPERM（未进入测试）；升级同一命令后 39/39。补同步清理反例时 39/40，原因是测试句柄漏填必需 dispose；补齐合同未弱化断言，最终 40/40。历史不追写为绿。
- 所有 14 个 `.mjs` 文件 `node --check` 退出 0。计数单测使用明确标注的合成资源形状，**不是实际浏览器资源证据**。
- 独立 `verify-document-preview.mjs` 退出 0；当前编译旧 root、antdv、CSS 和全部 7 个公开文件 SHA 与应用已安装 `5.8.4-query-wrap.20261008.1` 一致。这是编译产物证据，**不是新 tar 第 6 阶段通过**。
- 冻结 UI 四文件与上次 cleanup freeze SHA 完全相同；本轮没有重新 build、pack、消费新 tar、安装或运行浏览器。上一轮 cleanup 26/26、type/build/governance 与 Bohr 独审仍是其各自历史层，未替代本轮实际 tar。
- 收尾逐一复算本报告 14 个 gate/夹具 SHA 全相符；限定 `git diff --check` 退出 0。应用 `pnpm governance:all` 新运行退出 0（222 Rules、1026 source、75 verified/10 pending、33 治理反例）；它不是框架实际 tar、类型或浏览器证据。无独立 lint script，不声称运行 lint。

## 八阶段连接

1. common-ui 完整 vue-tsc。
2. fail-stop、旧出口/CSS/类型负例、合成 tar 身份和夹具负例。
3. 已冻结 preview 单元/组件测试。
4. 独立 Vite build，旧产物不变。
5. `pnpm pack` 到唯一诊断目录。
6. 实际 tar 解包/所有文件 hash、实际旧基线、公开严格 dts consumer（含 Promise-only、DOM props、旧 kind 类型负例）。pnpm 依赖解析采用应用**已安装旧 common-ui 的包内依赖树**，不修改 node_modules，不引用源码别名。
7. **硬阻断入口**：`document-preview-joint-browser.mjs` 不启动浏览器、不生成绿色 joint-browser.json，退出 2。当前既有 ICC MUST、三引擎/两基址/六视口实际联测均未闭合。
8. 独立同 tar review 收据，要求独立 reviewer、对应两 tar hash、真正 passed browser.json 和零 unresolvedMust；不能自批。

首/中/末非零、signal 或 spawn error 立即停止。`--through` 是诊断 partial，不是晋级。`--resume` 只允许前一个完整 partial；不接受 failed 检查点、不重建前面 tar。每次运行有独立 attempt 文件，旧失败不能被覆盖成通过。运行所有者只能 main；ICC 设计选择解决前不要执行联合发布。

## main 可执行命令（PowerShell）

```powershell
$previewFrame = 'C:/work/document/isme/guanhub/shennong/shennong-information-system/.codex-worktrees/shennong-frame-image-upload'
$previewConsumer = 'C:/work/document/isme/guanhub/shennong/shennong-information-system/shennong-erp-admin'
$previewGate = 'packages/effects/common-ui/scripts/document-preview-gates.mjs'
$previewPnpm = 'C:/install_scaffolding/nodejs/node_modules/pnpm/bin/pnpm.cjs'
Set-Location -LiteralPath $previewFrame
# 已核实际 pnpm.cjs 存在，--version 为 10.33.0；pnpm exec 的 npm_execpath 在本机为空，故显式传 CLI。
node --test packages/effects/common-ui/scripts/verify-document-preview.test.mjs packages/effects/common-ui/scripts/document-preview-gates.test.mjs packages/effects/common-ui/scripts/document-preview-artifact.test.mjs packages/effects/common-ui/scripts/document-preview-consumer/fixtures.test.mjs
node $previewGate --baseline "$previewConsumer/node_modules/@shennong/common-ui" --toolchain $previewConsumer --pnpm-cli $previewPnpm --through 4
```

入口打印独立 runRoot/stages.json。只有 main 要做单包实际制品诊断时再执行下列命令；本人未运行，不能解释为允许发布：

```powershell
# 填上上一命令实际打印的 runRoot，不用另一包/另一次路径冒充。
$previewCheckpoint = '<实际 common-ui runRoot>'
node $previewGate --baseline "$previewConsumer/node_modules/@shennong/common-ui" --toolchain $previewConsumer --pnpm-cli $previewPnpm --resume $previewCheckpoint --from 5 --through 6
```

实际 tar 位于 runRoot/shennong-common-ui-5.8.5-document-preview.20261009.1.tgz；第 6 阶段成功才生成 common-ui-artifact.json。阶段 7 的直接命令如下，**当前设计必然 BLOCKED/退出 2**，不是可运行浏览器联测命令：

```powershell
node packages/effects/common-ui/scripts/document-preview-joint-browser.mjs '<实际 common-ui-artifact.json>' '<同一 common-ui tgz>' '<实际 plugins artifact receipt>' '<同一 plugins tgz>' $previewConsumer
```

## 准备夹具与准确未验层

- `document-preview-consumer/fixtures.mjs`：2 页 PDF（实际 xref、标准 Helvetica、文字/色块）；真实 OOXML ZIP 2 表，第一表 61×55，字符串 001 与攻击形状仅文本，第二表明确内容；6 配置 1440×900、1024×768、768×500、390×844、360×740、1440 最大化/恢复。夹具结构测试已过，**未通过真实 parser/browser**。
- `probe.mjs`：公开 common-ui 独立入口、公开三 reader、已发布 Office Word generator、真实父 modal。DOCX 准备正文/表格/内部 PNG；公开同步 operation/result/dispose 合同一致；读取函数稳定并快照格式。仅源码准备，尚无双基址实际构建消费者、Playwright assertions、trace 或六视口几何结果。
- `resources.mjs`：真实 Worker/URL/canvas native 包装计数；operation/handle/frame、结果引用、DOM 主宿主观测。观察不替组件清理、不把原 dispose rejection 转成功，sync/async 失败保留。**实际 loading/close/replace/deactivate/unmount、迟到 A/B、零资源、DOCX 零 URL 均未运行**；不以计数单测代替真实引擎。
- 仍缺 plugins ICC 可行设计/实现/同 tar 全资产门禁及独审、实际 joint consumer 编译/浏览器 assertions/报告、真实六视口与父唯一最大化、sandbox 跨界攻击/网络观测、所有实际生命周期和预算边界、代表应用/D/设备。第 7 入口只负责任务停止，不能因其退出 2 就声称这些反例已验证。

## 文件冻结 SHA256

本批源码只在 `packages/effects/common-ui/scripts/`；下面路径相对此目录。已有 verify、identity、pack、review 文件也列入本 owner 门禁冻结，不表示本轮全部改写。

| 文件 | SHA256 |
|---|---|
| document-preview-artifact-identity.mjs | F6D46182B00BDF0C770DA5F2C951CBFC37591BF3901BA17083B50853EE700F86 |
| document-preview-artifact.mjs | DB68BC01B91BDF03D5636748637F87AA968EA1E14B68CB2F65FB6B4C4026C482 |
| document-preview-artifact.test.mjs | 786A7FAF15F8DCAC67F992E1803A21C99FAA9B3BF9E854CC862D7DC2DA4C022E |
| document-preview-gates.mjs | C971B15C4126D4269AB12FA116950E7ED187AE502978BDA6B02587F9C820315B |
| document-preview-gates.test.mjs | 04870FEB171FA1DC17E47F38F36701CC7E18D3DA708C03F229E4343814DF727C |
| document-preview-joint-browser.mjs | 4FAC0337C30DFE5B18F7D461A15DA93CB0023B2C2D83B3B38E984619FE43DA48 |
| document-preview-pack.mjs | 5383010E3F1EE42F4563D3A2D5FD1099B5AD5A331C4A0CC7C56A31B6D0DCD142 |
| document-preview-review.mjs | CA026747CD706F26EC0720B41D02A0BD46FF15FEF9AD5BE75364CEE6ECE31516 |
| verify-document-preview.mjs | 2EC06E25332BD7F4C62DF57EEF25EC1BDD5D9E9953CB7D085E4731EC16293133 |
| verify-document-preview.test.mjs | 6ACC594A3F7739CFBFC88686F0C9F2F8BD919D15C92FD52D65CE41BE9B5C2FBA |
| document-preview-consumer/fixtures.mjs | 982BAD1F8BFA3BC118404F8499ED736C86E0E7A042AEC04793059E27B6A9B0D9 |
| document-preview-consumer/fixtures.test.mjs | 4A6020EADEE35C05BE866EE9077754AD6F42AC0C07012B2363CF30FF9E41B34E |
| document-preview-consumer/probe.mjs | 442326D18F213E0B1657A1A428FB6BD0EFA3E1D9B6ECF64B294ACA748598BF58 |
| document-preview-consumer/resources.mjs | 1588F6BB6C70C5F7E1F38B719FA86AFA8AA3CB0BF071665F068600CD6C7C8B66 |

保持 UI 冻结：use-document-preview.ts BBF590ECACF44DCF5312044813C2D46B530B2DE88ACB0FEF88ECD9E3B59F4CFD；cleanup-failure.test.ts D7CFA23011B0BDA9A575306030638FF7B7867B9265B63A97CBADD261ADA6D23B；document-preview.vue 2520EE847FB45983758C1D8BE589019F24A1ADD520F27CE938283242C1117D0B；types.ts 9D1A7E66C7CCDF6CB04BB44A1523142CD5C613A93FC14678AD22F36819427814。独立编译 preview JS 72C77C7FDFCD7BC8BFA1F605208AB0104B43AA1C97561A41EAC2AC56830D625D。

下一安全动作：main 处理用户最小设计选择；若仅单包诊断，执行上面的 1～4/5～6，保留新失败。没有实际新 tar 收据及 ICC 方案/独审，不解锁 joint、不发布。不得选新引擎或把准备状态改为验收状态。
