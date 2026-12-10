import { ref, type MaybeRefOrGetter } from 'vue'
import { useSortable } from '@dnd-kit/vue/sortable'

export function useSortableProvider(input: { id: MaybeRefOrGetter<string>; index: MaybeRefOrGetter<number>; group: MaybeRefOrGetter<string>; disabled: MaybeRefOrGetter<boolean> }) {
  const element = ref<HTMLElement | null>(null)
  const handle = ref<HTMLElement | null>(null)

  useSortable({
    id: input.id,
    index: input.index,
    group: input.group,
    element,
    handle,
    disabled: input.disabled,
  })

  return { element, handle }
}
