// @vitest-environment happy-dom
import React, { act, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMiraFileDropZone } from '../apps/harness-react/src/hooks/useMiraFileDropZone'
import type { HarnessComposerHandle } from '../apps/harness-react/src/components/composer/HarnessComposer'

let root: Root, container: HTMLDivElement
const acceptDroppedFiles = vi.fn(async (_files: File[]) => true)
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('React', React)
  acceptDroppedFiles.mockClear()
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() })

function Zone({ enabled = true }: { enabled?: boolean }) {
  const composerRef = useRef<HarnessComposerHandle | null>({ acceptDroppedFiles } as unknown as HarnessComposerHandle)
  const zone = useMiraFileDropZone(composerRef, enabled)
  return <div className="conversation" {...zone.dropZoneProps}>
    {zone.dragActive && <div className="mira-conversation-drop-hint" role="status">释放以添加文件或文件夹</div>}
    <div className="messages">消息区</div>
    <form className="composer"
      onDragEnter={event => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); event.stopPropagation() }}
      onDragOver={event => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); event.stopPropagation() }}
      onDrop={event => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); event.stopPropagation() }}>
      <div className="editor" contentEditable suppressContentEditableWarning>输入框</div>
    </form>
  </div>
}

const hint = () => container.querySelector('.mira-conversation-drop-hint')
async function drag(type: string, target: Element, relatedTarget: Element | null = null) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [new File(['text'], 'notes.txt', { type: 'text/plain' })], dropEffect: '' } })
  Object.defineProperty(event, 'relatedTarget', { value: relatedTarget })
  await act(async () => { target.dispatchEvent(event) })
  return event
}

describe('conversation file drop overlay lifecycle', () => {
  it('clears the overlay when the drop lands on the inner composer that stops propagation', async () => {
    await act(async () => root.render(<Zone />))
    const conversation = container.querySelector('.conversation')!, editor = container.querySelector('.editor')!
    await drag('dragenter', conversation)
    await drag('dragenter', editor)
    expect(hint()).not.toBeNull()
    const drop = await drag('drop', editor)
    expect(drop.defaultPrevented).toBe(true)
    expect(hint()).toBeNull()
    expect(acceptDroppedFiles).not.toHaveBeenCalled()
  })
  it('clears the overlay when the drag leaves the window without a drop', async () => {
    await act(async () => root.render(<Zone />))
    const conversation = container.querySelector('.conversation')!
    await drag('dragenter', conversation)
    expect(hint()).not.toBeNull()
    const leave = new Event('dragleave', { bubbles: true, cancelable: true })
    Object.defineProperty(leave, 'dataTransfer', { value: { types: ['Files'], files: [] } })
    Object.defineProperty(leave, 'relatedTarget', { value: null })
    Object.defineProperty(leave, 'target', { value: document.documentElement })
    await act(async () => { document.dispatchEvent(leave) })
    expect(hint()).toBeNull()
  })
  it('keeps the overlay while moving between children and drops on the message area reach the composer', async () => {
    await act(async () => root.render(<Zone />))
    const conversation = container.querySelector('.conversation')!, messages = container.querySelector('.messages')!, editor = container.querySelector('.editor')!
    await drag('dragenter', conversation)
    await drag('dragleave', conversation, editor)
    expect(hint()).not.toBeNull()
    const drop = await drag('drop', messages)
    expect(drop.defaultPrevented).toBe(true)
    expect(hint()).toBeNull()
    expect(acceptDroppedFiles).toHaveBeenCalledOnce()
  })
})
