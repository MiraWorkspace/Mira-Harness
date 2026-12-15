import { miraMediaFormat } from '../../../../src/config/miraMedia'
import { miraImageMediaType } from '../../../../src/config/miraImage'

export function filePreviewKind(path: string): 'text' | 'bitmap' | 'svg' | 'media' | 'pdf' | 'office' {
  const format = miraMediaFormat(path)
  if (format) return ['word', 'sheet', 'presentation'].includes(format.kind) ? 'office' : format.kind === 'pdf' ? 'pdf' : 'media'
  const name = path.split('/').pop()!
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  return extension === 'svg' ? 'svg' : miraImageMediaType(path) ? 'bitmap' : 'text'
}

const fileLanguages: Record<string, string> = {
  ts: 'typescript', tsx: 'tsx', js: 'javascript', jsx: 'jsx', mjs: 'javascript', cjs: 'javascript',
  vue: 'vue', md: 'markdown', markdown: 'markdown', json: 'json', jsonc: 'jsonc',
  sh: 'shell', bash: 'shell', zsh: 'shell', py: 'python', css: 'css', scss: 'scss',
  html: 'html', htm: 'html', xml: 'xml', svg: 'xml', yaml: 'yaml', yml: 'yaml', sql: 'sql',
}

export function filePreviewLanguage(path: string) {
  const name = path.split('/').pop()!.toLowerCase()
  if (name === 'dockerfile') return 'dockerfile'
  if (name === 'makefile') return 'makefile'
  return fileLanguages[name.slice(name.lastIndexOf('.') + 1)] || 'text'
}

export function filePreviewAbsolutePath(directory: string | undefined, path: string) {
  if (!directory) return undefined
  const separator = directory.includes('\\') ? '\\' : '/'
  return directory.replace(/[\\/]+$/, '') + separator + path.replace(/\//g, separator)
}

export function filePreviewBreadcrumbs(directory: string | undefined, path: string) {
  const root = directory?.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop()
  return [...(root ? [root] : []), ...path.split('/')]
}

export type FilePreviewIdentity = { sessionId: string; path: string; directory?: string }

export function filePreviewKey({ sessionId, path, directory }: FilePreviewIdentity) {
  return JSON.stringify([sessionId, path, directory ?? null])
}

export type FilePreviewSnapshot = FilePreviewIdentity & (
  { status: 'loading' } | { status: 'ready'; content: string } | { status: 'error'; error: string }
)

type PreviewFileReader = (sessionId: string, path: string) => Promise<{ path: string; content: string }>

function startPreviewRead<T extends { path: string }>(readFile: (sessionId: string, path: string) => Promise<T>, toSnapshot: (result: T) => { status: 'ready'; content: string }, identity: FilePreviewIdentity, onChange: (snapshot: FilePreviewSnapshot) => void) {
  let disposed = false
  onChange({ ...identity, status: 'loading' })
  const failed = (error: unknown) => {
    if (!disposed) onChange({ ...identity, status: 'error', error: error instanceof Error ? error.message : '读取文件失败，请重试。' })
  }
  void readFile(identity.sessionId, identity.path).then(result => {
    if (disposed) return
    try {
      onChange(result.path === identity.path
        ? { ...identity, ...toSnapshot(result) }
        : { ...identity, status: 'error', error: '文件预览响应路径不匹配，请重试。' })
    } catch (error) { failed(error) }
  }, failed)
  return () => { disposed = true }
}

export function startFilePreviewRead(readFile: PreviewFileReader, sessionId: string, path: string, onChange: (snapshot: FilePreviewSnapshot) => void, directory?: string) {
  return startPreviewRead(readFile, result => ({ status: 'ready', content: result.content }), { sessionId, path, ...(directory !== undefined ? { directory } : {}) }, onChange)
}

function createPreviewReader(startRead: (onChange: (snapshot: FilePreviewSnapshot) => void) => () => void, onChange: (snapshot: FilePreviewSnapshot) => void) {
  let refreshVersion: number | undefined
  let watchVersion: number | undefined
  let disposeRead: (() => void) | undefined
  let current: FilePreviewSnapshot | undefined
  let pending = false
  return {
    read(active: boolean, refresh: number, watchRefresh = 0) {
      if (!active) {
        if (pending) { disposeRead?.(); watchVersion = undefined; pending = false }
        return
      }
      if (refreshVersion === refresh && watchVersion === watchRefresh) return
      const background = refreshVersion === refresh && current?.status === 'ready'
      disposeRead?.()
      refreshVersion = refresh
      watchVersion = watchRefresh
      disposeRead = startRead(snapshot => {
        pending = snapshot.status === 'loading'
        if (background && (pending
          || (snapshot.status === 'ready' && current?.status === 'ready' && snapshot.content === current.content))) return
        current = snapshot
        onChange(snapshot)
      })
    },
    dispose() {
      disposeRead?.()
      refreshVersion = undefined
      watchVersion = undefined
      current = undefined
      pending = false
    },
  }
}

export function createFilePreviewReader(readFile: PreviewFileReader, identity: FilePreviewIdentity, onChange: (snapshot: FilePreviewSnapshot) => void) {
  return createPreviewReader(callback => startFilePreviewRead(readFile, identity.sessionId, identity.path, callback, identity.directory), onChange)
}
