/** Display conversion only; the host still resolves symlinks and authorizes the read. */
export function miraToolRelativePath(target: string | undefined, directory?: string) {
  if (!target || target.includes('\0')) return undefined
  const windows = Boolean(directory && (/^[a-z]:[\\/]/i.test(directory) || directory.startsWith('\\\\')))
  if (!windows && target.includes('\\')) return undefined
  let path = windows ? target.replace(/\\/g, '/') : target
  const absolute = path.startsWith('/') || /^[a-z]:/i.test(path)
  if (absolute) {
    if (!directory) return undefined
    const root = (windows ? directory.replace(/\\/g, '/') : directory).replace(/\/+$/, '') + '/'
    const matches = windows ? path.toLowerCase().startsWith(root.toLowerCase()) : path.startsWith(root)
    if (!matches) return undefined
    path = path.slice(root.length)
  }
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') { if (!segments.length) return undefined; segments.pop() }
    else if (segment.includes(':')) return undefined
    else segments.push(segment)
  }
  return segments.length ? segments.join('/') : undefined
}
