<script setup lang="ts">
import type {
  ShennongReadonlyDetailEmits,
  ShennongReadonlyDetailProps,
  ShennongReadonlyDetailSlots,
} from './types';

import { computed } from 'vue';

import { Alert, Button, Spin, theme } from 'ant-design-vue';

import { ShennongFormGrid, ShennongFormGridItem } from '../../form-layout';
import { ShennongDataDialogBody } from '../data-dialog';
import ReadonlyDetailTable from './readonly-detail-table.vue';

defineOptions({ name: 'ShennongReadonlyDetail' });
const props = withDefaults(defineProps<ShennongReadonlyDetailProps>(), {
  appearance: 'legacy',
  layout: 'embedded',
  title: '',
  description: '',
  status: '',
  summary: () => [],
  showSectionNavigation: false,
  scrollOwner: 'self',
  loading: false,
  error: '',
  emptyText: '',
});
const emit = defineEmits<ShennongReadonlyDetailEmits>();
defineSlots<ShennongReadonlyDetailSlots>();
const DOCUMENT_FIELD_LAYOUT = { maxColumns: 3, rowGap: 16 };

const navigationSections = computed(() => props.sections.filter(section => section.title));
const sectionElements = new Map<string, HTMLElement>();
const { token } = theme.useToken();
const readingStyle = computed(() => props.appearance === 'reading' ? {
  '--sn-detail-text': token.value.colorText,
  '--sn-detail-label': `color-mix(in srgb, ${token.value.colorTextSecondary} 80%, ${token.value.colorText} 20%)`,
  '--sn-detail-border': token.value.colorBorderSecondary,
  '--sn-detail-surface': token.value.colorBgContainer,
  '--sn-detail-fill': token.value.colorFillQuaternary,
  '--sn-detail-highlight': token.value.colorFillSecondary,
  '--sn-detail-primary': token.value.colorPrimary,
  '--sn-detail-radius': `${token.value.borderRadius}px`,
} : undefined);

function registerSection(key: string, element: unknown) {
  if (element instanceof HTMLElement) sectionElements.set(key, element);
  else sectionElements.delete(key);
}

function showSection(key: string) {
  sectionElements.get(key)?.scrollIntoView({ block: 'nearest' });
}
</script>

<template>
  <ShennongDataDialogBody
    class="sn-readonly-detail"
    :class="{ 'sn-readonly-detail--reading': appearance === 'reading', 'sn-readonly-detail--document': appearance === 'reading' && layout === 'document' }"
    :style="readingStyle"
    :data-scroll-owner="appearance === 'reading' ? scrollOwner : undefined"
    aria-label="详情内容"
    :aria-busy="loading"
  >
    <div v-if="loading" class="sn-readonly-detail__state" role="status">
      <Spin /><span>加载中</span>
    </div>
    <div v-else-if="error" class="sn-readonly-detail__state">
      <Alert :message="error" type="error" show-icon />
      <Button @click="emit('retry')">重试</Button>
    </div>
    <div v-else :key="recordKey" class="sn-readonly-detail__sections" :class="{ 'sn-readonly-detail__sections--document': appearance === 'reading' && layout === 'document' }" tabindex="0" role="region" aria-label="详情分组">
      <header v-if="appearance === 'reading' && (title || description || status || $slots.actions)" class="sn-readonly-detail__header">
        <div>
          <div class="sn-readonly-detail__identity"><h2 v-if="title">{{ title }}</h2><span v-if="status" class="sn-readonly-detail__status">{{ status }}</span></div>
          <p v-if="description" class="sn-readonly-detail__description">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="sn-readonly-detail__actions"><slot name="actions"></slot></div>
      </header>
      <dl v-if="appearance === 'reading' && summary.length > 0" class="sn-readonly-detail__summary">
        <div v-for="field in summary" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ field.value ?? emptyText }}</dd></div>
      </dl>
      <div v-if="appearance === 'reading' && $slots.navigation" class="sn-readonly-detail__navigation-slot"><slot name="navigation"></slot></div>
      <nav v-if="appearance === 'reading' && showSectionNavigation && navigationSections.length > 1" class="sn-readonly-detail__navigation" aria-label="详情分组定位">
        <button v-for="section in navigationSections" :key="section.key" type="button" @click="showSection(section.key)">{{ section.title }}</button>
      </nav>
      <section
        v-for="section in sections"
        :key="section.key"
        :ref="appearance === 'reading' ? element => registerSection(section.key, element) : undefined"
        :aria-label="section.title"
      >
        <h3 v-if="section.title" class="sn-readonly-detail__heading">
          {{ section.title }}
        </h3>
        <ShennongFormGrid v-if="section.kind === 'fields'" v-bind="{ ...(appearance === 'reading' && layout === 'document' ? DOCUMENT_FIELD_LAYOUT : {}), ...fieldLayout, ...section.fieldLayout }">
          <ShennongFormGridItem
            v-for="field in section.fields"
            :key="field.key"
            :span="field.span ?? 1"
          >
            <dl class="sn-readonly-detail__field">
              <dt>{{ field.label }}</dt>
              <dd
                :class="{
                  'sn-readonly-detail__multiline':
                    field.display === 'multiline',
                }"
              >
                <slot
                  name="field"
                  :section="section"
                  :field="field"
                  :value="field.value"
                  >
{{ field.value ?? emptyText }}
</slot>
              </dd>
            </dl>
          </ShennongFormGridItem>
        </ShennongFormGrid>
        <ReadonlyDetailTable v-else :section="section" :empty-text="emptyText" :reading="appearance === 'reading'">
          <template #cell="context">
<slot name="cell" v-bind="context">
{{
              context.value ?? emptyText
            }}
</slot>
</template>
        </ReadonlyDetailTable>
        <slot name="section-footer" :section="section"></slot>
      </section>
      <div v-if="appearance === 'reading' && $slots.default" class="sn-readonly-detail__content"><slot></slot></div>
      <div v-if="appearance === 'reading' && $slots.footer" class="sn-readonly-detail__footer"><slot name="footer"></slot></div>
    </div>
  </ShennongDataDialogBody>
</template>

<style scoped>
.sn-readonly-detail {
  color: var(--ant-color-text, inherit);
}
.sn-readonly-detail__sections {
  display: grid;
  gap: 1rem;
  min-width: 0;
}
.sn-readonly-detail__sections > section {
  min-width: 0;
}
.sn-readonly-detail__heading {
  margin: 0 0 0.75rem;
  font-size: 1rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.sn-readonly-detail__field {
  margin: 0 0 0.75rem;
}
.sn-readonly-detail__field dt {
  color: var(--ant-color-text-secondary, inherit);
}
.sn-readonly-detail__field dd {
  margin: 0.25rem 0 0;
  min-height: 1.5em;
  overflow-wrap: anywhere;
}
.sn-readonly-detail__multiline {
  white-space: pre-wrap;
}
.sn-readonly-detail__state {
  display: grid;
  justify-items: start;
  gap: 0.75rem;
  padding: 1rem;
}
.sn-readonly-detail--reading {
  container-type: inline-size;
  color: var(--sn-detail-text);
  background: var(--sn-detail-surface);
}
.sn-readonly-detail--reading[data-scroll-owner='parent'] { max-height: none; overflow: visible; }
.sn-readonly-detail--reading[data-scroll-owner='parent'] :deep(.sn-data-dialog-body__scroll) { overflow: visible; }
.sn-readonly-detail--reading .sn-readonly-detail__header,
.sn-readonly-detail--reading .sn-readonly-detail__identity,
.sn-readonly-detail--reading .sn-readonly-detail__actions,
.sn-readonly-detail--reading .sn-readonly-detail__navigation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
.sn-readonly-detail--reading .sn-readonly-detail__header { justify-content: space-between; }
.sn-readonly-detail--reading h2 { margin: 0; font-size: 1.25rem; font-weight: 600; overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__description { margin: 0.5rem 0 0; color: var(--sn-detail-label); overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__status { padding: 0.125rem 0.5rem; border-radius: var(--sn-detail-radius); background: var(--sn-detail-highlight); }
.sn-readonly-detail--reading .sn-readonly-detail__summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: 1rem;
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--sn-detail-border);
  border-radius: var(--sn-detail-radius);
}
.sn-readonly-detail--reading .sn-readonly-detail__summary dt { color: var(--sn-detail-label); }
.sn-readonly-detail--reading .sn-readonly-detail__summary dd { margin: 0.375rem 0 0; font-size: 1.125rem; font-weight: 600; overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__navigation { border-bottom: 1px solid var(--sn-detail-border); padding-bottom: 0.75rem; }
.sn-readonly-detail--reading .sn-readonly-detail__navigation button { min-block-size: 2.75rem; padding: 0.375rem 0.5rem; border: 1px solid var(--sn-detail-border); border-radius: var(--sn-detail-radius); background: var(--sn-detail-surface); color: var(--sn-detail-text); font: inherit; }
.sn-readonly-detail--reading .sn-readonly-detail__navigation button:focus-visible { outline: 2px solid var(--sn-detail-primary); outline-offset: 2px; }
.sn-readonly-detail--reading .sn-readonly-detail__field { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); column-gap: 1rem; align-items: baseline; margin-bottom: 1rem; }
.sn-readonly-detail--reading .sn-readonly-detail__field dt { color: var(--sn-detail-label); font-weight: 400; overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__field dt::after { content: '：'; }
.sn-readonly-detail--reading .sn-readonly-detail__field dd { margin: 0; font-weight: 600; color: var(--sn-detail-text); }
.sn-readonly-detail--reading .sn-readonly-detail__sections > section + section { border-top: 1px solid var(--sn-detail-border); padding-top: 1rem; }
.sn-readonly-detail--reading :deep(th) { background: var(--sn-detail-fill); color: var(--sn-detail-text); border-bottom-color: var(--sn-detail-border); }
.sn-readonly-detail--reading :deep(td) { color: var(--sn-detail-text); border-bottom-color: var(--sn-detail-border); }
.sn-readonly-detail--reading :deep(.sn-readonly-detail__fixed) { background: var(--sn-detail-surface); }
.sn-readonly-detail--reading .sn-readonly-detail__content { min-width: 0; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-descriptions-item-label),
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-label > label) { color: var(--sn-detail-label); font-weight: 400; white-space: normal; overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-descriptions-item-content),
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-control-input-content) { color: var(--sn-detail-text); font-weight: 600; overflow-wrap: anywhere; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-required::before) { display: none; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item) { margin-bottom: 1rem; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-row) { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); gap: .75rem; align-items: baseline; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-label) { padding: 0; text-align: start; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(.ant-form-item-control) { min-width: 0; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(table .ant-form-item-row) { display: block; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(dl dt) { color: var(--sn-detail-label); font-weight: 400; }
.sn-readonly-detail--reading .sn-readonly-detail__content :deep(dl dd) { color: var(--sn-detail-text); font-weight: 600; }
@container (max-width: 24rem) {
  .sn-readonly-detail--reading .sn-readonly-detail__field { column-gap: 0.75rem; }
}
.sn-readonly-detail :deep(.sn-readonly-detail__table-scroll) {
  position: relative;
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}
.sn-readonly-detail :deep(.sn-readonly-detail__table) {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.sn-readonly-detail :deep(th),
.sn-readonly-detail :deep(td) {
  padding: 0.5rem;
  border-bottom: 1px solid var(--ant-color-border, currentColor);
  text-align: start;
  vertical-align: top;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.sn-readonly-detail :deep(.sn-readonly-detail__caption) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
}
.sn-readonly-detail :deep(.sn-readonly-detail__pagination) {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-top: 0.75rem;
}
</style>

<style scoped>
.sn-readonly-detail__sections--document { padding: 1.5rem; }
.sn-readonly-detail--document > :deep(.sn-data-dialog-body__scroll) { min-width: 0; }
.sn-readonly-detail__sections--document > section {
  padding: 1.25rem;
  border: 1px solid var(--sn-detail-border);
  border-radius: var(--sn-detail-radius);
}
.sn-readonly-detail__sections--document > .sn-readonly-detail__content,
.sn-readonly-detail__sections--document > .sn-readonly-detail__footer { display: grid; gap: 1rem; min-width: 0; }
.sn-readonly-detail__sections--document > section .sn-readonly-detail__field { margin-bottom: 0; }
.sn-readonly-detail__sections--document > .sn-readonly-detail__summary { background: var(--sn-detail-fill); }
@container (max-width: 40rem) {
  .sn-readonly-detail__sections--document { padding: 1rem; }
  .sn-readonly-detail__sections--document > section { padding: 1rem; }
}
</style>
