import { useContext, useEffect, useState } from 'react'
import type { ToolCallRecord } from '../../../../../src/config/harness'
import { MiraConversationContext } from './MiraConversationMessages'
import { useMiraToolFilePath } from './MiraConversationDetails'
import { ImageToolPreview } from './run-progress'

export function MiraToolImagePreview({ imageRef }: { imageRef: NonNullable<ToolCallRecord['imageRef']> }) {
  const { controller, sessionId, active } = useContext(MiraConversationContext)
  const path = useMiraToolFilePath(imageRef.path)
  const [result, setResult] = useState<{ key: string; image?: NonNullable<ToolCallRecord['image']>; error?: string }>()
  const key = JSON.stringify([sessionId, path])
  useEffect(() => {
    if (!sessionId || !active || !path) return
    let current = true
    setResult(undefined)
    void controller.readImageFor(sessionId, path).then(image => {
      if (current) setResult({ key, image: { content: image.dataBase64, mediaType: image.mediaType, path } })
    }).catch(() => { if (current) setResult({ key, error: '图片预览加载失败，可通过文件链接打开。' }) })
    return () => { current = false }
  }, [sessionId, active, path, key, controller])
  if (!path) return <p className="mira-tool-image-note" role="note">外部图片，已通过工具查看：{imageRef.path}</p>
  if (!result || result.key !== key) return <p className="mira-tool-image-note" role="status">正在加载图片预览…</p>
  if (result.error) return <p className="mira-tool-image-note" role="note">{result.error}</p>
  return <div className="mira-tool-image"><ImageToolPreview image={result.image!} /></div>
}
