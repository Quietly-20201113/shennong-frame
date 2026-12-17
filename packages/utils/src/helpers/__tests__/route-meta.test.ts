import type { RouteMeta } from 'vue-router';

import type { RouteMeta as FrameworkRouteMeta } from '@shennong-core/typings';

import { describe, expectTypeOf, it } from 'vitest';

describe('route metadata source contract', () => {
  it('loads the public framework contract without built typings artifacts', () => {
    expectTypeOf<RouteMeta>().toExtend<FrameworkRouteMeta>();
    expectTypeOf<RouteMeta['authority']>().toEqualTypeOf<
      string[] | undefined
    >();
    expectTypeOf<RouteMeta['activeIcon']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<RouteMeta['order']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<RouteMeta['icon']>().toEqualTypeOf<
      FrameworkRouteMeta['icon']
    >();
    expectTypeOf<RouteMeta['badgeType']>().toEqualTypeOf<
      FrameworkRouteMeta['badgeType']
    >();
  });
});
