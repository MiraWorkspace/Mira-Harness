import { arrayMove } from '@dnd-kit/sortable'

export function reorderProviders(ids: string[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= ids.length || to >= ids.length || from === to) return ids
  return arrayMove(ids, from, to)
}
