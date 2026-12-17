import type { RouteMeta as FrameworkRouteMeta } from '@shennong-core/typings';

import 'vue-router';

// 源码门禁使用公开类型，不依赖 typings 尚未构建的 dist 声明。
declare module 'vue-router' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface RouteMeta extends FrameworkRouteMeta {}
}
