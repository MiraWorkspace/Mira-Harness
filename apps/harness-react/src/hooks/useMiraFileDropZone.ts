import { useEffect, useState, type DragEvent } from 'react'
import type { HarnessComposerHandle } from '../components/composer/HarnessComposer'

export function useMiraFileDropZone(composerRef: { current: HarnessComposerHandle | null }, enabled = true) {
  const [dragActive, setDragActive] = useState(false)
  useEffect(() => {
    setDragActive(false)
    if (!enabled) return
    const files = (event: globalThis.DragEvent) => Boolean(event.dataTransfer?.types.includes('Files'))
    const guard = (event: globalThis.DragEvent) => { if (files(event) && !event.defaultPrevented) event.preventDefault() }
    const outside = (event: globalThis.DragEvent) => { if (files(event) && !event.relatedTarget && event.target === document.documentElement) setDragActive(false) }
    const end = (event: globalThis.DragEvent) => { if (files(event)) setDragActive(false) }
    document.addEventListener?.('dragover', guard)
    document.addEventListener?.('drop', guard)
    document.addEventListener?.('drop', end, true)
    document.addEventListener?.('dragend', end)
    document.addEventListener?.('dragleave', outside)
    return () => { document.removeEventListener?.('dragover', guard); document.removeEventListener?.('drop', guard); document.removeEventListener?.('drop', end, true); document.removeEventListener?.('dragend', end); document.removeEventListener?.('dragleave', outside) }
  }, [enabled])
  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!enabled || event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault(); setDragActive(true)
  }
  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!enabled || event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false)
  }
  const onDrop = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return
    setDragActive(false)
    if (!enabled || event.defaultPrevented) return
    event.preventDefault()
    void composerRef.current?.acceptDroppedFiles(Array.from(event.dataTransfer.files))
  }
  return { dragActive, dropZoneProps: { onDragEnter, onDragOver, onDragLeave, onDrop } }
}
