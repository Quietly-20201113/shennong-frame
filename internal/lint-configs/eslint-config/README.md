# @shennong/eslint-config

神农 Vue 3 / TypeScript 应用的 ESLint Flat Config。

```js
import { defineConfig } from '@shennong/eslint-config';

export default await defineConfig();
```

配置通过消费者工作目录中的 TypeScript 项目服务解析 `tsconfig`，兼容单应用的 `tsconfig.json` 和 monorepo 的项目引用。

仅作为开发依赖安装。规则实现由本包维护，消费者不得复制配置文件。
