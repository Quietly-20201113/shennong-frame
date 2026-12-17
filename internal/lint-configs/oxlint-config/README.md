# @shennong/oxlint-config

神农应用的 Oxlint 配置，包含 Vue、TypeScript 和 Tailwind 规则。

```js
import { defineConfig } from '@shennong/oxlint-config';

export default defineConfig();
```

Tailwind 入口通过公开的 `@shennong/tailwind-config/theme` 导出解析，不依赖框架仓库目录。
