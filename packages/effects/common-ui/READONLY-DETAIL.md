# 通用只读详情（本地验证版本）

## 2026-11-04 显式文档布局

当前候选 `5.8.10-reading-layout.20261104.2` 已在本地4873以 `reading-layout-validation` 发布，ERP精确锁定安装；状态仍为VALIDATING，未发布远程或设为latest。下方 `.7` 是本批兼容基线及历史记录。

- `appearance="reading" layout="document"` 显式启用文档布局；默认layout仍为embedded，legacy及已有reading调用不改变布局。文档正文宽容器padding24、窄容器16，分组间距16；布局选择器仅作用于当前实例，不给嵌套embedded审计组件重复加边框/内边距。
- `fieldLayout` 支持现有FormGrid的maxColumns、minFieldWidth、columnGap、rowGap；fields分组也可覆盖fieldLayout。document默认最多3列、rowGap16，实际列数由内容容器宽度决定；长字段沿用span=full。embedded原默认最多2列保持。
- 公开 `ShennongReadonlyDetailGroup`，可选title，default插槽用于原业务页签、附件、表格等特殊内容。组件只提供语义section/标题、主题边框和组内间距，不读取业务数据或启用控件。
- `footer` 插槽位于字段分组和default正文之后，承接调用方提供的操作记录等末尾资料；原section-footer合同不变。新增公开类型 `ShennongReadonlyDetailFieldLayout`。
- ERP本轮六个指定弹窗与四个直接消费者完成受控API夹具浏览器矩阵；公共4文件32项、局部类型与修改文件lint通过。原159条CSS规则保留，document-preview/form-layout四个产物字节不变。生产账号、真实API、物理设备和共享采用仍未验，不以此关闭整页迁移验收。证据见ERP既有 `fix-migrated-detail-field-gaps/reading-mode-implementation-20261103.md`。

## 2026-11-03 显式阅读模式

当前本地候选系列 `5.8.10-reading-detail.20261103.*`，生命周期VALIDATING，非latest，不代表远程共享发布。原默认 `appearance="legacy"` 保持；业务必须显式选 `appearance="reading"`。下方2026-10历史信息保留原身份，不能作为当前应用接入结论。

当前候选为 `.7`。真实应用自定义亮色token下曾测得标签对比度4.18:1，reading标签现以次级文字80%与主文字20%混合，仍响应主题并与值区分；不写入全局token、不修改legacy默认。桌面显式数值列按align对齐；手机摘要展开采用左标签/右值的字段卡片，不能用桌面列布局断言替代手机字段完整性核验。

- reading提供可选title/description/status/summary、showSectionNavigation，分组顺序及字段/取值仍由调用方提供。actions/navigation插槽用于原业务动作与页签；scrollOwner默认self，放入已有纵滚Modal时显式设parent。
- reading的default插槽承接既有特殊内容、Descriptions或详情Form，其标签和值使用Ant当前主题token，保留子内容业务结构。不会转换、扫描、抓取或启用子控件；调用方负责显式替换只读分支中的禁用展示。
- `ShennongReadonlyValue` 从antdv公开入口导入，是不发出修改事件的文本展示。支持value、displayValue、checked、options、fieldNames、emptyText及default插槽。displayValue优先，checked false显示“否”，0保留；字典由业务传入，原码回退保留，不请求API。disabled/控件事件不会透传到DOM，不影响编辑分支及真正禁用的业务动作。
- 表格columns可选align=start/center/end、fixed=right，只有reading生效；固定偏移按实际列宽计算。保持原分页、行key及slot，不擅自新增操作。
- table分组可选mobileSummaryKeys，应用明确选择已有列作为手机摘要；reading下实际表格容器≤40rem切为摘要卡片并可展开完整原单元格。桌面仍是原表格；同一单元格slot不复制挂载，原分页和行key保留。未提供此项仍为局部横滚表格；不替业务猜测核心列。
- 特殊Form插槽在reading下采用与普通字段相同的7.5em标签列和语义主题，表格内部FormItem不占隐藏标签列；default内容的dl元数据保持标签400/值600。新建/编辑不应选reading容器，不改变控件校验及事件。
- 电子档案及下载模块不采用reading；禁止改变全局Form/Descriptions/Input/disabled样式。亮暗主题、实际入口、低高与宽窄、特殊只读及排除兼容须由消费者分层验证，不以公共组件测试算所有页面完成。

2026-10-15后续状态：`5.8.7-readonly-detail.20261015.1`已发布到`http://localhost:4873/`并设为本地latest，ERP已精确安装。401为未使用现有有效凭据，已补齐当前用户npm配置。生命周期VALIDATING；本版本未发布远程。以下候选描述保留原交付背景，当前证据见ERP `openspec/changes/fix-migrated-detail-field-gaps/local-package-install-20261015.md`。业务客户代表页及其余9页尚待接入验收。

`ShennongReadonlyDetail` 从 `@shennong/common-ui/antdv` 导入。组件只展示内容；外层继续使用原有 Modal/Drawer，由应用在打开时直接提供标题。不得从第一条字段、接口响应或组件内部推断窗口标题。

本次扩展真实框架工作树 `.codex-worktrees/shennong-frame-image-upload` 的现有 common-ui。主框架 checkout 的 common-ui 5.7.3 与消费基线不匹配，未修改。消费基线和回退版本为 `5.8.6-form-container.20261011.1`，安装来源配置为 `http://localhost:4873/`。候选版本 `5.8.7-readonly-detail.20261015.1` 尚未发布；在版本发布并读回验证前不要在 ERP 执行升级。Changeset: `.changeset/readable-readonly-details.md`。

## 完整公开合同

[types.ts](src/antdv/readonly-detail/types.ts) 是完整公开合同，包含：

- `ShennongReadonlyDetailValue`、`ShennongReadonlyDetailField`、`ShennongReadonlyDetailColumn`、`ShennongReadonlyDetailRow`、`ShennongReadonlyDetailSection`、`ShennongReadonlyDetailProps`。
- `ShennongReadonlyDetailFieldSlotProps`、`ShennongReadonlyDetailCellSlotProps`、`ShennongReadonlyDetailSectionFooterSlotProps`、`ShennongReadonlyDetailSlots`、`ShennongReadonlyDetailEmits`。

以上类型均可从 `@shennong/common-ui/antdv` 公开导入。`field` 接收 `{ section, field, value }`，`cell` 接收 `{ section, column, row, value }`，`section-footer` 接收 `{ section }`；`retry` 无参数。

顺序完全由 sections/fields/columns/rows 决定。数值 0 与空字符串保留，仅 null/undefined 使用 emptyText（默认空字符串）。文本通过 Vue 插值转义；图片、附件和业务链接交由插槽渲染，链接安全与图片替代文字由调用方负责。条件插槽返回空内容时，未处理项回退到默认文本。

默认不分页；`pagination: { pageSize: 20, showSizeChanger: true }` 仅对所有已传入行本地分页。pageSize 必须为正整数。切换 recordKey 重建显示内容并回第一页；缩短 rows 时将页码限定到有效页。不会修改 props、排序输入数组、请求、重试、轮询、缓存或保存。loading 优先于 error，二者都隐藏之前的内容；错误通过业务传入 error 展示，重试仅 emit。

字段复用 `ShennongFormGrid`/`ShennongFormGridItem`，在实际内容宽度 656px 起为两列，窄于此值为一列，数字跨度截断到实际列数。组件复用 `ShennongDataDialogBody` 的高度约束与纵向滚动，宽表在内部可聚焦区域横向滚动。原 Form/Modal/Drawer 合同未修改。按项目既有入口加载 `@shennong/common-ui/style.css`，构建 JS 也保留框架自动 CSS 注入。

## 接入示例

```vue
<script setup lang="ts">
import { ShennongReadonlyDetail } from '@shennong/common-ui/antdv';
import type { ShennongReadonlyDetailSection } from '@shennong/common-ui/antdv';

// 应用负责查询、字典名称、日期、精度、单位、布尔和条件标签转换。
const sections: readonly ShennongReadonlyDetailSection[] = [
  {
    kind: 'fields',
    key: 'main',
    title: '基本内容',
    fields: [
      { key: 'name', label: '名称', value: '示例记录' },
      { key: 'quantity', label: '数量', value: 0 },
      {
        key: 'note',
        label: '说明',
        value: '第一行\n第二行',
        display: 'multiline',
        span: 'full',
      },
    ],
  },
  {
    kind: 'table',
    key: 'entries',
    title: '明细',
    columns: [
      { key: 'name', title: '名称' },
      { key: 'quantity', title: '数量' },
    ],
    rows: [
      { key: 'a', cells: { name: '明细 A', quantity: 0 } },
      { key: 'b', cells: { name: '明细 B', quantity: 12 } },
    ],
  },
];
</script>

<template>
  <!-- 放入页面已有 Modal/Drawer；打开时直接设置业务标题。 -->
  <ShennongReadonlyDetail record-key="record-42" :sections="sections">
    <template #field="{ field, value }">
      <img
        v-if="field.key === 'picture' && typeof value === 'string'"
        :src="value"
        alt="记录图片"
      />
    </template>
    <template #cell="{ column, value }">
      <a
        v-if="column.key === 'attachment' && typeof value === 'string'"
        :href="value"
        >查看附件</a
      >
    </template>
    <template #section-footer="{ section }">
      <p v-if="section.key === 'entries'">应用计算的合计或业务说明</p>
    </template>
  </ShennongReadonlyDetail>
</template>
```

异步页面另传 `:loading="isLoading" :error="detailError" @retry="loadCurrentDetail"`。切换记录时先更新 recordKey 与 loading，完成当前记录请求后再更新 sections；请求归属及旧响应拒绝由应用负责。

## 可复制给 ERP 详情会话的接入说明

本次仅完成框架能力；ERP 依赖和十页源码未修改。客户、人员、供应商、物料、字典、客户地址、物料库存、行政区划、成本对象、参数设置为计划消费者，不能记为已接入或已验收。发布后先精确锁定已验证版本，并同步既有 pnpm.overrides 和 lockfile；不要只修改 dependencies 的范围。先验证客户代表页，再接其余九页。只用业务 API 实际返回内容构造 sections；逐字段/分录和原业务详情核对，字典、日期、单位、精度和权限保留在业务层。标题由页面打开现有窗口时直接提供。图片/附件使用条件 slots，未处理项依赖默认回退；表格默认不分页，启用时必须传入完整明细。失败时由当前记录所属查询处理 retry。保留上述旧版本及 lockfile 作为回退点；本任务未修改任何 ERP 页面，也不代表十页 MIG-014 验收通过。
