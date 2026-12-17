# @shennong/styles

神农应用共享样式包，继承 `@shennong-core/design` 的设计令牌和基础样式。

## 用法

```bash
pnpm add @shennong/styles
```

应用入口导入：

```ts
import '@shennong/styles';
```

## 安全区

主入口提供四向、默认值为 `0px` 的安全区令牌：

- `--sn-safe-area-top`
- `--sn-safe-area-right`
- `--sn-safe-area-bottom`
- `--sn-safe-area-left`

按需使用显式工具类，不会自动给 `html` 或 `body` 增加内边距：

- `sn-safe-area-padding-{top|right|bottom|left}`
- `sn-safe-area-padding-inline`
- `sn-safe-area-padding-block`
- `sn-safe-area-padding`

组件已有固定内边距时，优先通过 `calc(<原间距> + var(--sn-safe-area-*, 0px))` 组合，避免工具类覆盖原间距。
