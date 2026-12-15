// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HarnessMessage, ToolCallRecord } from '../src/config/harness'
import { MiraAssistantProcess } from '../apps/harness-react/src/components/conversation/MiraAssistantProcess'
import { MiraConversationContext } from '../apps/harness-react/src/components/conversation/MiraConversationMessages'
import { MiraConversationDetails, MiraConversationDetailMemory } from '../apps/harness-react/src/components/conversation/MiraConversationDetails'
import { messageImageFiles, renderCompletedMarkdown } from '../apps/harness-react/src/components/conversation/markdown'
import { AssistantMessageParts } from '../apps/harness-react/src/components/conversation/AssistantMessageParts'
import { renderToStaticMarkup } from 'react-dom/server'

let container: HTMLDivElement, root: Root
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('React', React); container = document.createElement('div'); document.body.append(container); root = createRoot(container) })
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() })

describe('generated image conversation', () => {
  it('keeps the loading card through post-processing and displays the final workspace file after completion', async () => {
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'running', createdAt: 1 }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    const id = 'a'.repeat(64)
    const preview = { id, path: 'sword.png', mediaType: 'image/png', byteLength: 5, url: `http://127.0.0.1:2345/mira-media/${id}`, thumbnailUrl: `http://127.0.0.1:2345/mira-media/${id}/thumbnail`, previewUrl: `http://127.0.0.1:2345/mira-media/${id}/preview` }
    const openImageFor = vi.fn(async () => preview), closeMedia = vi.fn(async () => undefined)
    const context = { controller: { openImageFor, closeMedia }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    const memory = new MiraConversationDetailMemory()
    const render = async (streaming: boolean) => act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={memory} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, { ...tool }]])} streaming={streaming} /></MiraConversationDetails></MiraConversationContext.Provider>))
    await render(true)
    expect(container.textContent).toContain('正在生成图片')
    const loading = container.querySelector('.mira-generated-image-loading')!
    expect(loading.querySelector('.mira-generated-image-clouds')).not.toBeNull()
    expect(loading.querySelector('.mira-generated-image-sheen')).not.toBeNull()
    expect(loading.hasAttribute('data-processing')).toBe(false)
    expect(loading.querySelector('[role="status"]')).toBeNull()
    // Existing sessions can have a successful generation record without image bytes.
    tool.status = 'ok'
    await render(true)
    expect(container.textContent).toContain('图片已生成，正在处理')
    expect(container.querySelector('.mira-generated-image-loading[data-processing]')).not.toBeNull()
    expect(container.querySelector('.mira-generated-image-card')).toBeNull()
    message.parts!.push({ id: 'answer', type: 'text', text: '[下载剑](sword.png)', state: 'complete', startedAt: 2 })
    await render(false)
    expect(openImageFor).toHaveBeenCalledWith('session', 'sword.png')
    expect(container.querySelector<HTMLImageElement>('.mira-generated-image-card img')?.src).toBe(preview.thumbnailUrl)
    await act(async () => container.querySelector('img[alt="生成的图片"]')!.dispatchEvent(new Event('load')))
    expect(container.querySelector('a')?.hidden).toBe(true)
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="预览生成的图片"]')!.click())
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.querySelector<HTMLImageElement>('[role="dialog"] .mira-attachment-preview__placeholder')?.src).toBe(preview.thumbnailUrl)
    expect(document.querySelector<HTMLImageElement>('[role="dialog"] .mira-attachment-preview__body > img:not(.mira-attachment-preview__placeholder)')?.src).toBe(preview.url)
    expect(document.querySelector('[aria-label^="图片缩放"]')).not.toBeNull()
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="关闭附件预览"]')!.click())
    expect(closeMedia).not.toHaveBeenCalled()
  })

  it('shows the real image preview error instead of hiding it behind a generic message', async () => {
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'ok', createdAt: 1 }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }, { id: 'answer', type: 'text', text: '[截图](.mira/shots/final.png)', state: 'complete', startedAt: 2 }] }
    const context = { controller: { openImageFor: vi.fn(async () => { throw new Error('图片文件为空或无法读取，请检查文件后重试。') }) }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    const memory = new MiraConversationDetailMemory()
    await act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={memory} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, tool]])} /></MiraConversationDetails></MiraConversationContext.Provider>))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('图片文件为空或无法读取，请检查文件后重试。')
    expect(container.querySelector('a')?.hidden).toBe(false)
  })

  it('loads path-only generated image records through the thumbnail URL', async () => {
    const id = 'b'.repeat(64)
    const preview = { id, path: '.mira/generated-images/picture.png', mediaType: 'image/png', byteLength: 5, url: `http://127.0.0.1:2345/mira-media/${id}`, thumbnailUrl: `http://127.0.0.1:2345/mira-media/${id}/thumbnail`, previewUrl: `http://127.0.0.1:2345/mira-media/${id}/preview` }
    const openImageFor = vi.fn(async () => preview)
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'ok', createdAt: 1, image: { mediaType: 'image/png', path: preview.path } }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    const context = { controller: { openImageFor, closeMedia: vi.fn(async () => undefined) }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    await act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={new MiraConversationDetailMemory()} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, tool]])} streaming /></MiraConversationDetails></MiraConversationContext.Provider>))
    expect(openImageFor).toHaveBeenCalledWith('session', preview.path)
    expect(container.querySelector<HTMLImageElement>('.mira-generated-image-card img')?.src).toBe(preview.thumbnailUrl)
  })

  it('falls back through preview derivatives to the original image stream when a thumbnail fails', async () => {
    const id = 'c'.repeat(64)
    const preview = { id, path: '.mira/generated-images/picture.png', mediaType: 'image/png', byteLength: 5, url: `http://127.0.0.1:2345/mira-media/${id}`, thumbnailUrl: `http://127.0.0.1:2345/mira-media/${id}/thumbnail`, previewUrl: `http://127.0.0.1:2345/mira-media/${id}/preview` }
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'ok', createdAt: 1, image: { mediaType: 'image/png', path: preview.path } }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    const context = { controller: { openImageFor: vi.fn(async () => preview), closeMedia: vi.fn(async () => undefined) }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    await act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={new MiraConversationDetailMemory()} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, tool]])} streaming /></MiraConversationDetails></MiraConversationContext.Provider>))
    const image = () => container.querySelector<HTMLImageElement>('.mira-generated-image-card img')!
    expect(image().src).toBe(preview.thumbnailUrl)
    await act(async () => image().dispatchEvent(new Event('error')))
    expect(image().src).toBe(preview.previewUrl)
    await act(async () => image().dispatchEvent(new Event('error')))
    expect(image().src).toBe(preview.url)
    await act(async () => image().dispatchEvent(new Event('load')))
    expect(container.querySelector<HTMLButtonElement>('.mira-generated-image-card')?.style.visibility).toBe('')
  })

  it('prefers the workspace image URL for legacy records with inline content and falls back to content on load failure', async () => {
    const id = 'd'.repeat(64)
    const preview = { id, path: 'legacy.png', mediaType: 'image/png', byteLength: 5, url: `http://127.0.0.1:2345/mira-media/${id}`, thumbnailUrl: `http://127.0.0.1:2345/mira-media/${id}/thumbnail`, previewUrl: `http://127.0.0.1:2345/mira-media/${id}/preview` }
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'ok', createdAt: 1, image: { content: '{{SECRET_m9x2p1q8}}', mediaType: 'image/png', path: preview.path } }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    const openImageFor = vi.fn().mockResolvedValueOnce(preview).mockRejectedValueOnce(new Error('文件不存在'))
    const context = { controller: { openImageFor, closeMedia: vi.fn(async () => undefined) }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    const render = async () => act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={new MiraConversationDetailMemory()} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, tool]])} streaming /></MiraConversationDetails></MiraConversationContext.Provider>))
    await render()
    expect(openImageFor).toHaveBeenCalledWith('session', preview.path)
    expect(container.querySelector<HTMLImageElement>('.mira-generated-image-card img')?.src).toBe(preview.thumbnailUrl)
    await act(async () => container.querySelector('img[alt="生成的图片"]')!.dispatchEvent(new Event('load')))
    await act(async () => root.unmount())
    root = createRoot(container)
    await render()
    const fallback = container.querySelector<HTMLImageElement>('.mira-generated-image-card img')
    expect(fallback?.src.startsWith('data:image/png;base64,')).toBe(true)
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('only resolves image links inside the workspace', () => {
    expect(messageImageFiles('[file](out/sword.png) [other](/outside/x.png) [web](https://example.com/a.png) [doc](x.pdf)', '/workspace')).toEqual(['out/sword.png'])
  })

  it('shows each finished picture while later tools are still running, then keeps one copy after completion', async () => {
    const first: ToolCallRecord = { id: 'first', runId: 'run', tool: 'generate_image', target: '', status: 'ok', createdAt: 1, image: { content: '{{SECRET_fjykwsrc}}', mediaType: 'image/png', path: 'first.png' } }
    const second: ToolCallRecord = { id: 'second', runId: 'run', tool: 'generate_image', target: '', status: 'running', createdAt: 2 }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'first-part', type: 'tool', toolCallId: 'first' }, { id: 'second-part', type: 'tool', toolCallId: 'second' }] }
    const openImageFor = vi.fn()
    const context = { controller: { openImageFor, closeMedia: vi.fn(async () => undefined) }, sessionId: 'session', session: { workingDirectory: '/workspace' }, active: true } as unknown as React.ContextType<typeof MiraConversationContext>
    const memory = new MiraConversationDetailMemory()
    const render = async (streaming: boolean) => act(async () => root.render(<MiraConversationContext.Provider value={context}><MiraConversationDetails memory={memory} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[first.id, first], [second.id, second]])} streaming={streaming} /></MiraConversationDetails></MiraConversationContext.Provider>))
    await render(true)
    expect(container.querySelectorAll<HTMLImageElement>('.mira-generated-image-card img')).toHaveLength(1)
    expect(container.querySelector<HTMLImageElement>('.mira-generated-image-card img')?.src).toContain('{{SECRET_fjykwsrc}}')
    expect(container.querySelectorAll('.mira-generated-image-loading')).toHaveLength(1)
    second.status = 'ok'; second.image = { content: '{{SECRET_lxjwqhbn}}', mediaType: 'image/png', path: 'second.png' }
    await render(true)
    expect(container.querySelectorAll<HTMLImageElement>('.mira-generated-image-card img')).toHaveLength(2)
    expect(container.querySelectorAll('.mira-generated-image-loading')).toHaveLength(0)
    message.parts!.push({ id: 'answer', type: 'text', text: '两张图都已生成。', state: 'complete', startedAt: 3 })
    await render(false)
    expect(container.querySelectorAll('.mira-generated-image-card img')).toHaveLength(2)
    expect(container.textContent).not.toContain('正在生成图片')
  })

  it('renders workspace markdown pictures as file links instead of broken img tags, keeping web images intact', () => {
    const html = renderCompletedMarkdown('![AI 失误宠物照](pet.png)\n\n![remote](https://example.com/a.png)', undefined, undefined, '/workspace')
    expect(html).not.toContain('<img src="pet.png"')
    expect(html).toContain('mira-message-file-link')
    expect(html).toContain('AI 失误宠物照')
    expect(html).toContain('href="/workspace/pet.png"')
    expect(html).toContain('<img src="https://example.com/a.png"')
    const hidden = renderCompletedMarkdown('[下载](pet.png)', undefined, undefined, '/workspace', ['pet.png'])
    expect(hidden).toContain('hidden')
  })

  it('falls back to the CSS develop placeholder when WebGL2 is unavailable', async () => {
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'running', createdAt: 1 }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    await act(async () => root.render(<MiraConversationContext.Provider value={{ active: true } as unknown as React.ContextType<typeof MiraConversationContext>}><MiraConversationDetails memory={new MiraConversationDetailMemory()} scope="session"><MiraAssistantProcess message={message} toolsById={new Map([[tool.id, tool]])} streaming /></MiraConversationDetails></MiraConversationContext.Provider>))
    expect(container.querySelector('.mira-aurora')).toBeNull()
    expect(container.querySelector('.mira-generated-image-clouds')).not.toBeNull()
    expect(container.querySelector('.mira-generated-image-sheen')).not.toBeNull()
    expect(container.textContent).toContain('正在生成图片')
  })

  it('shows permission controls before generation starts', () => {
    const tool: ToolCallRecord = { id: 'image', runId: 'run', tool: 'generate_image', target: '', status: 'waiting-confirm', createdAt: 1 }
    const message: HarnessMessage = { id: 'reply', runId: 'run', role: 'assistant', content: '', createdAt: 1, parts: [{ id: 'image-part', type: 'tool', toolCallId: 'image' }] }
    const html = renderToStaticMarkup(<AssistantMessageParts message={message} toolsById={new Map([[tool.id, tool]])} streaming permissionPartId="image-part" permission={{ request: { requestId: 'approval', sessionId: 'session', toolCallId: 'image', runId: 'run', title: '允许生成图片？', detail: '' }, placement: 'inline', responding: false, onRespond: vi.fn() }} />)
    expect(html).toContain('允许生成图片？')
    expect(html).not.toContain('正在生成图片')
  })
})
