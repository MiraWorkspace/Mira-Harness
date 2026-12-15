import { ImageOff, LoaderCircle, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { useMiraImagePreview } from '../../hooks/useMiraImagePreview'
import type { PilotController } from '../../state/pilot-state'
import { MiraImagePreview } from './MiraImagePreview'

export function MiraWorkspaceImage({ controller, sessionId, path, active, refresh, onRetry, onDecodeChange }: {
  controller: Pick<PilotController, 'openImageFor' | 'closeMedia'>; sessionId: string; path: string; active: boolean; refresh: number
  onRetry(): void
  onDecodeChange?(failed: boolean): void
}) {
  const { preview, error } = useMiraImagePreview({
    active,
    path,
    open: typeof controller?.openImageFor === 'function' ? file => controller.openImageFor(sessionId, file) : undefined,
    close: typeof controller?.closeMedia === 'function' ? id => controller.closeMedia(id) : undefined,
    refresh,
  })
  const [fallbackId, setFallbackId] = useState<string>()
  if (error) return <div className="mira-file-preview__notice" role="alert"><ImageOff size={20} /><p>{error}</p><button type="button" className="pilot-inline-button" onClick={onRetry}><RotateCw size={14} />重试</button></div>
  if (!preview) return <div className="mira-file-preview__notice" role="status"><LoaderCircle size={18} className="pilot-spin" /><span>正在加载图片…</span></div>
  const source = fallbackId === preview.id ? preview.url : preview.previewUrl
  return <MiraImagePreview
    title={path.split('/').pop()!}
    source={source}
    sourcePath={path}
    active={active}
    onRetry={onRetry}
    onDecodeChange={failed => {
      if (failed && fallbackId !== preview.id && preview.previewUrl !== preview.url) setFallbackId(preview.id)
      else onDecodeChange?.(failed)
    }}
  />
}
