import type {
  ComponentOptionsMixin,
  DefineComponent,
  PublicProps,
  SlotsType,
} from 'vue';

import type {
  ShennongQueryToolbarProps,
  ShennongQueryToolbarSlots,
} from './types';

declare const component: DefineComponent<
  ShennongQueryToolbarProps,
  {},
  {},
  {},
  {},
  ComponentOptionsMixin,
  ComponentOptionsMixin,
  {},
  string,
  PublicProps,
  Readonly<ShennongQueryToolbarProps>,
  {},
  SlotsType<ShennongQueryToolbarSlots>
>;

export default component;
