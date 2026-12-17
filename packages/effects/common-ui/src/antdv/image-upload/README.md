# ShennongImageUpload

`ShennongImageUpload` 是 `@shennong/common-ui/antdv` 的受控图片上传组件。

## 责任边界

- 组件负责选择、格式/大小/数量校验、进度、预览、失败重试和确认移除。
- 消费方通过 `upload` 回调负责传输，通过 `resolvePreview` 回调按需取得预览地址。
- `key` 是不透明标识；组件不解释或拼接业务附件 ID。
- 移除只更新受控列表并发出事件，不删除服务端文件。
- 组件不包含网关地址、鉴权、业务 DTO、字段名或客户配置。
- 文件选择后立即显示“正在上传”，数字进度只作补充；消费方通过 `statusChange` 获取上传中和失败数量，并决定是否允许提交业务表单。

## 示例

```vue
<ShennongImageUpload
  v-model="images"
  :accepted-types="['image/png', 'image/jpeg']"
  :max-count="2"
  :max-size-mb="8"
  multiple
  :upload="uploadImage"
  :resolve-preview="resolveImagePreview"
  @status-change="handleUploadState"
/>
```

消费方应只将 `status === 'done'` 的项目写入业务表单，并在 `isUploading` 为真或 `failedCount` 大于零时阻止业务表单提交。远端删除、业务字段校验和标识序列化由消费方负责。

## 大选择区（可选）

`selectionMode` 默认为 `compact`，保留原选择按钮和预览排列。消费方可显式设置 `selection-mode="dropzone"`：选择区全宽、位于预览前，最小高度 176px，支持点击、Enter/空格和拖拽图片；亮色、暗色均沿用当前主题语义颜色。`buttonText` 继续控制选择文字，不新增上传配置。

大选择区复用 Ant Upload 与现有 `beforeUpload` 校验和上传回调。`multiple=false` 保持一次一张，`multiple=true` 可同批选择；格式、大小、数量、上传中和禁用限制保持原规则。满额、禁用或上传中仍保留选择区和当前状态说明，不开放选择。文件误拖至本上传组件的预览区域只阻止浏览器打开文件，不触发上传或预览；其他页面区域不添加事件处理。

`selectionHint` 为可选说明，仅覆盖大选择区的格式、大小和数量提示；不传时保留原提示，不参与文件校验。消费方应按已经确认的上传规则提供说明，不能通过提示文字改变限制。

`showFullName` 默认为 `false`，保持原动作。显式启用时，每张图片提供带原文件名上下文的“查看全名”按钮；使用当前 Ant 主题的点击弹层显示原始完整名称，长名称可换行。该动作支持键盘和触屏，不改变文件名、附件标识、上传、预览或移除状态。
