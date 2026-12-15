import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFilePreviewReader, filePreviewKind, type FilePreviewSnapshot } from '../apps/harness-react/src/lib/file-preview'
import { miraImagePixelRatio, miraImageDisplaySize, miraSvgImageSource } from '../apps/harness-react/src/lib/image-preview'
import { validateMiraImagePreview } from '../apps/harness-react/src/lib/mira-image-preview'
import { FilePreviewPanel } from '../apps/harness-react/src/components/workspace/FilePreviewPanel'
import type { PilotController } from '../apps/harness-react/src/state/pilot-state'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Mira authorized image preview', () => {
  it.each(['apng', 'avif', 'bmp', 'gif', 'ico', 'jpeg', 'jpg', 'png', 'webp'])('recognizes %s as bitmap without text highlighting', extension => {
    expect(filePreviewKind(`assets/logo.${extension.toUpperCase()}`)).toBe('bitmap')
  })
  it('keeps SVG text and unknown extensions on their respective preview paths', () => {
    expect(filePreviewKind('logo.SVG')).toBe('svg')
    expect(filePreviewKind('notes.md')).toBe('text')
    expect(filePreviewKind('archive.unknown')).toBe('text')
    expect(filePreviewKind('README')).toBe('text')
    expect(filePreviewKind('png')).toBe('text')
    expect(filePreviewKind('svg')).toBe('text')
  })
  it('validates localhost media URLs, response paths and image MIME types', () => {
    const id = 'a'.repeat(64)
    const preview = { id, path: 'logo.png', mediaType: 'image/png', byteLength: 8, url: `http://127.0.0.1:2345/mira-media/${id}`, thumbnailUrl: `http://127.0.0.1:2345/mira-media/${id}/thumbnail`, previewUrl: `http://127.0.0.1:2345/mira-media/${id}/preview` }
    expect(validateMiraImagePreview(preview, 'logo.png')).toEqual(preview)
    expect(() => validateMiraImagePreview({ ...preview, path: 'other.png' }, 'logo.png')).toThrow('路径不匹配')
    expect(() => validateMiraImagePreview({ ...preview, mediaType: 'image/svg+xml' })).toThrow('响应无效')
    expect(() => validateMiraImagePreview({ ...preview, mediaType: 'text/html' })).toThrow('响应无效')
    expect(() => validateMiraImagePreview({ ...preview, url: 'https://example.com/mira-media/' + id })).toThrow('响应无效')
    expect(() => validateMiraImagePreview({ ...preview, thumbnailUrl: preview.url })).toThrow('响应无效')
    expect(() => validateMiraImagePreview({ ...preview, previewUrl: `${preview.url}/thumbnail` })).toThrow('响应无效')
  })
  it('cancels a pending same-revision text read on hide and starts a new read on activation', async () => {
    const stale = deferred<{ path: string; content: string }>()
    const fresh = { path: 'logo.png', content: 'Fresh' }
    const read = vi.fn().mockReturnValueOnce(stale.promise).mockResolvedValueOnce(fresh)
    const snapshots: FilePreviewSnapshot[] = []
    const reader = createFilePreviewReader(read, { sessionId: 'alpha', path: 'logo.png' }, snapshot => snapshots.push(snapshot))
    reader.read(true, 0); reader.read(false, 0)
    stale.resolve({ path: 'logo.png', content: 'Stale' }); await stale.promise
    expect(snapshots.at(-1)).toMatchObject({ status: 'loading' })
    reader.read(true, 0); await Promise.resolve()
    expect(read).toHaveBeenCalledTimes(2)
    expect(snapshots.at(-1)?.status).toBe('ready')
    reader.dispose()
  })
  it('folds retina bitmap physical pixels to CSS size and fits SVG to the available canvas', () => {
    expect(miraImagePixelRatio('assets/logo@2x.png')).toBe(2)
    expect(miraImagePixelRatio('C:\\assets\\logo@3x.PNG')).toBe(3)
    expect(miraImagePixelRatio('logo@1.5x.png')).toBe(1.5)
    expect(miraImagePixelRatio('logo@0x.png')).toBe(1)
    expect(miraImagePixelRatio('logo@2x-copy.png')).toBe(1)
    expect(miraImageDisplaySize('logo@2x.png', 240, 120, false)).toEqual({ width: 120, height: 60 })
    expect(miraImageDisplaySize('logo.png', 240, 120, false)).toBeUndefined()
    expect(miraImageDisplaySize('logo@2x.svg', 240, 120, true)).toBeUndefined()
  })
  it('encodes SVG as a data image rather than executable DOM or a remote URL', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    expect(miraSvgImageSource(svg)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
  })
  it('exposes a loading-disabled image attachment action without text source controls', () => {
    vi.stubGlobal('React', React)
    const html = renderToStaticMarkup(React.createElement(FilePreviewPanel, { controller: {} as PilotController, sessionId: 'alpha', path: 'logo.png', directory: '/tmp/Mira', active: true, onAddFile: vi.fn() }))
    expect(html).toContain('aria-label="刷新文件"')
    expect(html).toContain('aria-label="文件预览选项"')
    expect(html).toContain('aria-label="将当前文件加入对话" disabled=""')
    expect(html).not.toContain('自动换行')
    expect(html).not.toContain('复制文件内容')
  })
})
