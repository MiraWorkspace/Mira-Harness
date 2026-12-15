import { isMiraImageMediaType, type MiraImagePreview } from '../../../../src/config/miraImage'

function assertPreviewUrl(value: unknown, id: string, suffix: string) {
  if (typeof value !== 'string') throw new Error('图片预览响应无效，请重试。')
  let url: URL
  try { url = new URL(value) } catch { throw new Error('图片预览响应无效，请重试。') }
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.username || url.password
    || url.search || url.hash || url.pathname !== `/mira-media/${id}${suffix}`) throw new Error('图片预览响应无效，请重试。')
}

export function validateMiraImagePreview(value: unknown, path?: string): MiraImagePreview {
  if (!value || typeof value !== 'object') throw new Error('图片预览响应无效，请重试。')
  const preview = value as Partial<MiraImagePreview>
  if (path !== undefined && preview.path !== path) throw new Error('图片预览响应路径不匹配，请重试。')
  if (typeof preview.id !== 'string' || !/^[a-f0-9]{64}$/.test(preview.id) || typeof preview.path !== 'string'
    || !isMiraImageMediaType(preview.mediaType) || !Number.isSafeInteger(preview.byteLength) || (preview.byteLength ?? -1) < 0) throw new Error('图片预览响应无效，请重试。')
  assertPreviewUrl(preview.url, preview.id, '')
  assertPreviewUrl(preview.thumbnailUrl, preview.id, '/thumbnail')
  assertPreviewUrl(preview.previewUrl, preview.id, '/preview')
  return preview as MiraImagePreview
}
