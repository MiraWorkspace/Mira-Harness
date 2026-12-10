<script setup lang="ts">
import { useSortableProvider } from '../composables/useSortableProvider'

const props = defineProps<{ id: string; index: number; group?: string; rootClass?: string; disabled?: boolean }>()
const { element, handle } = useSortableProvider({
  id: () => props.id,
  index: () => props.index,
  group: () => props.group || 'model-providers',
  disabled: () => Boolean(props.disabled),
})

function setElement(value: unknown) {
  element.value = value as HTMLElement | null
}

function setHandle(value: unknown) {
  handle.value = value as HTMLElement | null
}
</script>

<template>
  <div :ref="setElement" :class="rootClass || 'prov'">
    <slot :handle="setHandle" />
  </div>
</template>
