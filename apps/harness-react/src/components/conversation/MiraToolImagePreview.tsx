import type { ToolCallRecord } from '../../../../../src/config/harness'
import { useMiraToolFilePath } from './MiraConversationDetails'
import { ImageToolPreview } from './run-progress'

export function MiraToolImagePreview({ imageRef }: { imageRef: NonNullable<ToolCallRecord['imageRef']> }) {
  const path = useMiraToolFilePath(imageRef.path)
  if (!path) return <p className="mira-tool-image-note" role="note">外部图片，已通过工具查看：{imageRef.path}</p>
  return <div className="mira-tool-image"><ImageToolPreview image={{ path, mediaType: imageRef.mediaType }} loading={<p className="mira-tool-image-note" role="status">正在加载图片预览…</p>} errorClassName="mira-tool-image-note" /></div>
}
