const imageFormats: Record<string, string> = {
  apng: 'image/apng',
  avif: 'image/avif',
  bmp: 'image/bmp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export function miraImageMediaType(path: string) {
  const name = path.split(/[\\/]/).pop() ?? ''
  const dot = name.lastIndexOf('.')
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  return Object.prototype.hasOwnProperty.call(imageFormats, extension) ? imageFormats[extension] : undefined
}

export function isMiraImageMediaType(value: unknown): value is string {
  return typeof value === 'string' && Object.values(imageFormats).includes(value)
}

export interface MiraImagePreview {
  id: string
  path: string
  mediaType: string
  byteLength: number
  url: string
  thumbnailUrl: string
  previewUrl: string
}
