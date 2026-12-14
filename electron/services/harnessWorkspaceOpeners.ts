import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { resolveHarnessWorkspacePath, workspaceFileError } from './harnessWorkspaceFiles'

export type HarnessSystemOpener = { id: string; name: string; icon?: string }
export type HarnessSystemOpeners = { default?: HarnessSystemOpener; applications: HarnessSystemOpener[] }

const MAX_OPENERS = 24
const MAX_ICON_BYTES = 48_000

function runScript(language: 'JavaScript', source: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => execFile('/usr/bin/osascript', ['-l', language, '-e', source, ...args], { shell: false, encoding: 'utf8', timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (error, output) => error ? reject(error) : resolve(output)))
}

const LIST_SOURCE = `
ObjC.import('AppKit');
function run(argv) {
  const workspace = $.NSWorkspace.sharedWorkspace;
  const url = $.NSURL.fileURLWithPath(argv[0]);
  const preferred = workspace.URLForApplicationToOpenURL(url);
  const apps = workspace.URLsForApplicationsToOpenURL(url);
  const output = [];
  const count = Math.min(apps.count, ${MAX_OPENERS});
  for (let index = 0; index < count; index++) {
    const path = ObjC.unwrap(apps.objectAtIndex(index).path);
    output.push({ path, name: ObjC.unwrap($.NSFileManager.defaultManager.displayNameAtPath(path)) });
  }
  return JSON.stringify({ default: preferred ? ObjC.unwrap(preferred.path) : '', applications: output });
}`

const ICON_SOURCE = `
ObjC.import('AppKit');
function run(argv) {
  const icon = $.NSWorkspace.sharedWorkspace.iconForFile(argv[0]);
  const size = $.NSMakeSize(32, 32);
  const canvas = $.NSImage.alloc.initWithSize(size);
  canvas.lockFocus;
  $.NSGraphicsContext.currentContext.imageInterpolation = $.NSImageInterpolationHigh;
  icon.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, 32, 32), $.NSMakeRect(0, 0, icon.size.width, icon.size.height), $.NSCompositingOperationSourceOver, 1);
  canvas.unlockFocus;
  const tiff = canvas.TIFFRepresentation;
  const rep = $.NSBitmapImageRep.imageRepWithData(tiff);
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}));
  return ObjC.unwrap(png.base64EncodedStringWithOptions(0));
}`

const OPEN_SOURCE = `
ObjC.import('AppKit');
function run(argv) {
  return ObjC.unwrap($.NSWorkspace.sharedWorkspace.openFileWithApplication(argv[0], argv[1])) ? 'ok' : 'failed';
}`

async function resolveTarget(workspacePath: string, path: string) {
  try {
    const root = await resolveHarnessWorkspacePath(workspacePath, '')
    const file = await resolveHarnessWorkspacePath(workspacePath, path)
    return file.target || root.target
  } catch (error) { throw workspaceFileError(error) }
}

/** Mirrors the desktop "Open With" list: only applications the system reports for this exact file. */
export async function listHarnessSystemOpeners(workspacePath: string, path: string): Promise<HarnessSystemOpeners> {
  if (process.platform !== 'darwin') return { applications: [] }
  const target = await resolveTarget(workspacePath, path)
  let parsed: { default?: unknown; applications?: unknown }
  try { parsed = JSON.parse(await runScript('JavaScript', LIST_SOURCE, [target])) }
  catch { return { applications: [] } }
  const entries = Array.isArray(parsed?.applications) ? parsed.applications as Array<{ path?: unknown; name?: unknown }> : []
  const openers = entries.flatMap(entry => {
    if (typeof entry?.path !== 'string' || !entry.path.startsWith('/') || entry.path.includes('\0')) return []
    const name = (typeof entry.name === 'string' && entry.name ? entry.name : basename(entry.path)).replace(/\.app$/i, '')
    return [{ id: entry.path, name }]
  })
  const applications = await Promise.all(openers.map(async opener => {
    try {
      const icon = (await runScript('JavaScript', ICON_SOURCE, [opener.id])).trim()
      return icon.length <= MAX_ICON_BYTES && /^[A-Za-z0-9+/=]+$/.test(icon) ? { ...opener, icon: `data:image/png;base64,${icon}` } : opener
    } catch { return opener }
  }))
  return { applications, ...(typeof parsed?.default === 'string' && parsed.default ? { default: applications.find(opener => opener.id === parsed.default) } : {}) }
}

export async function openHarnessWorkspaceInSystemApp(workspacePath: string, path: string, applicationPath: string, authorize: () => void = () => {}): Promise<void> {
  if (process.platform !== 'darwin') throw new Error('当前系统不支持系统打开方式')
  if (typeof applicationPath !== 'string' || !applicationPath.startsWith('/') || applicationPath.includes('\0') || applicationPath.length > 4096) throw new Error('打开方式无效')
  const target = await resolveTarget(workspacePath, path)
  authorize()
  try {
    const result = (await runScript('JavaScript', OPEN_SOURCE, [target, applicationPath])).trim()
    if (result !== 'ok') throw new Error('open failed')
  } catch { throw new Error('无法用所选应用打开，请确认应用仍然可用。') }
}
