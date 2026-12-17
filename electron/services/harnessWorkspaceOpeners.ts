import { execFile, spawn } from 'node:child_process'
import { basename, win32 } from 'node:path'
import { app } from 'electron'
import { resolveHarnessWorkspacePath, workspaceFileError } from './harnessWorkspaceFiles'

export type HarnessSystemOpener = { id: string; name: string; icon?: string }
export type HarnessSystemOpeners = { default?: HarnessSystemOpener; applications: HarnessSystemOpener[] }

const MAX_OPENERS = 24
const MAX_ICON_BYTES = 48_000
const MAX_APPLICATION_PATH = 4096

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

const WINDOWS_ASSOC_TYPE = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

[ComImport, Guid("F04061AC-1659-4A3F-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMiraAssocHandler {
  [PreserveSig] int GetName(out IntPtr ppsz);
  [PreserveSig] int GetUIName(out IntPtr ppsz);
  [PreserveSig] int GetIconLocation(out IntPtr pszPath, out int pIndex);
  [PreserveSig] int IsRecommended();
  [PreserveSig] int MakeDefault([MarshalAs(UnmanagedType.LPWStr)] string pszDescription);
  [PreserveSig] int Invoke(IntPtr pdo);
  [PreserveSig] int CreateInvoker(IntPtr pdo, out IntPtr ppInvoker);
}

[ComImport, Guid("973810AE-9599-4B88-9E4D-6EE98C9552DA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMiraEnumAssocHandlers {
  [PreserveSig] int Next(uint celt, out IMiraAssocHandler handler, out uint fetched);
}

public class MiraAssocHandlerEntry {
  public string path { get; set; }
  public string name { get; set; }
}

public class MiraAssocHandlerResult {
  public string defaultPath { get; set; }
  public MiraAssocHandlerEntry[] applications { get; set; }
}

public static class MiraShellAssoc {
  private const int MaxOpeners = 24;
  private const int AssocStrExecutable = 2;
  private const int AssocStrFriendlyAppName = 4;

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
  private static extern int SHAssocEnumHandlers(string pszExtra, int afFilter, out IMiraEnumAssocHandlers handlers);

  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
  private static extern int AssocQueryStringW(uint flags, int kind, string assoc, string extra, StringBuilder buffer, ref uint size);

  public static MiraAssocHandlerResult List(string target) {
    MiraAssocHandlerResult result = new MiraAssocHandlerResult();
    result.defaultPath = "";
    List<MiraAssocHandlerEntry> entries = new List<MiraAssocHandlerEntry>();
    HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    string extension = Path.GetExtension(target);
    if (!string.IsNullOrEmpty(extension)) {
      string defaultExecutable = ReadAssoc(extension, AssocStrExecutable);
      string defaultName = ReadAssoc(extension, AssocStrFriendlyAppName);
      string defaultPath;
      bool hasDefault = TryNormalizeExecutable(defaultExecutable, out defaultPath);
      TryEnumerate(extension, 1, entries, seen);
      TryEnumerate(extension, 0, entries, seen);
      if (hasDefault) {
        MiraAssocHandlerEntry matched = FindEntry(entries, defaultPath, defaultName);
        if (matched == null) {
          AddEntry(entries, seen, defaultPath, defaultName);
          if (entries.Count > 0) matched = entries[entries.Count - 1];
        }
        if (matched != null) {
          result.defaultPath = matched.path;
          int index = entries.IndexOf(matched);
          if (index > 0) {
            entries.RemoveAt(index);
            entries.Insert(0, matched);
          }
        }
      }
    }
    result.applications = entries.ToArray();
    return result;
  }

  private static void TryEnumerate(string extension, int filter, List<MiraAssocHandlerEntry> entries, HashSet<string> seen) {
    if (entries.Count >= MaxOpeners) return;
    IMiraEnumAssocHandlers enumerator = null;
    try {
      if (SHAssocEnumHandlers(extension, filter, out enumerator) != 0 || enumerator == null) return;
      for (int index = 0; index < MaxOpeners && entries.Count < MaxOpeners; index++) {
        IMiraAssocHandler handler = null;
        uint fetched = 0;
        int next = enumerator.Next(1, out handler, out fetched);
        if (next != 0 || fetched == 0 || handler == null) break;
        try {
          IntPtr pathPtr = IntPtr.Zero;
          IntPtr namePtr = IntPtr.Zero;
          int pathStatus = handler.GetName(out pathPtr);
          int nameStatus = handler.GetUIName(out namePtr);
          AddEntry(entries, seen, ReadString(pathStatus, pathPtr), ReadString(nameStatus, namePtr));
        } catch {
        } finally {
          if (handler != null) Marshal.ReleaseComObject(handler);
        }
      }
    } catch {
    } finally {
      if (enumerator != null) {
        try { Marshal.ReleaseComObject(enumerator); } catch {}
      }
    }
  }

  private static string ReadAssoc(string extension, int kind) {
    try {
      uint capacity = 0;
      AssocQueryStringW(0, kind, extension, null, null, ref capacity);
      if (capacity == 0) return "";
      StringBuilder buffer = new StringBuilder((int)capacity);
      uint length = capacity;
      int status = AssocQueryStringW(0, kind, extension, null, buffer, ref length);
      return status == 0 ? buffer.ToString() : "";
    } catch {
      return "";
    }
  }

  private static string ReadString(int status, IntPtr pointer) {
    if (pointer == IntPtr.Zero) return "";
    string value = "";
    try {
      value = status == 0 ? (Marshal.PtrToStringUni(pointer) ?? "") : "";
    } finally {
      Marshal.FreeCoTaskMem(pointer);
    }
    return value;
  }

  private static void AddEntry(List<MiraAssocHandlerEntry> entries, HashSet<string> seen, string rawPath, string rawName) {
    string path;
    if (!TryNormalizeExecutable(rawPath, out path) || !seen.Add(path)) return;
    string name = CleanName(rawName);
    if (name.Length == 0) name = FriendlyName(path);
    if (name.Length == 0) name = Path.GetFileNameWithoutExtension(path);
    MiraAssocHandlerEntry entry = new MiraAssocHandlerEntry();
    entry.path = path;
    entry.name = name;
    entries.Add(entry);
  }

  private static bool TryNormalizeExecutable(string rawPath, out string path) {
    path = "";
    if (string.IsNullOrWhiteSpace(rawPath)) return false;
    try {
      path = Path.GetFullPath(Environment.ExpandEnvironmentVariables(rawPath.Trim().Trim('"')));
    } catch {
      path = "";
      return false;
    }
    if (!path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || !File.Exists(path)) {
      path = "";
      return false;
    }
    return true;
  }

  private static string CleanName(string value) {
    return string.IsNullOrWhiteSpace(value) ? "" : value.Trim().Trim('"');
  }

  private static MiraAssocHandlerEntry FindEntry(List<MiraAssocHandlerEntry> entries, string path, string name) {
    foreach (MiraAssocHandlerEntry entry in entries) {
      if (string.Equals(entry.path, path, StringComparison.OrdinalIgnoreCase)) return entry;
    }
    if (!string.IsNullOrEmpty(name)) {
      foreach (MiraAssocHandlerEntry entry in entries) {
        if (string.Equals(entry.name, name, StringComparison.OrdinalIgnoreCase)) return entry;
      }
    }
    return null;
  }

  private static string FriendlyName(string path) {
    try {
      FileVersionInfo info = FileVersionInfo.GetVersionInfo(path);
      if (!string.IsNullOrWhiteSpace(info.FileDescription)) return info.FileDescription.Trim();
      if (!string.IsNullOrWhiteSpace(info.ProductName)) return info.ProductName.Trim();
    } catch {
    }
    return "";
  }
}
`

const WINDOWS_ASSOC_TYPE_BASE64 = Buffer.from(WINDOWS_ASSOC_TYPE, 'utf8').toString('base64')
const WINDOWS_LOOKUP_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$typeDefinition = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${WINDOWS_ASSOC_TYPE_BASE64}'))
Add-Type -TypeDefinition $typeDefinition
$result = [MiraShellAssoc]::List($env:MIRA_OPENER_TARGET)
$result | ConvertTo-Json -Compress -Depth 4
`
const WINDOWS_LOOKUP_COMMAND = Buffer.from(WINDOWS_LOOKUP_SCRIPT, 'utf16le').toString('base64')

async function resolveTarget(workspacePath: string, path: string) {
  try {
    const root = await resolveHarnessWorkspacePath(workspacePath, '')
    const file = await resolveHarnessWorkspacePath(workspacePath, path)
    return file.target || root.target
  } catch (error) { throw workspaceFileError(error) }
}

async function listMacOpeners(target: string): Promise<HarnessSystemOpeners> {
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

function runWindowsLookup(target: string): Promise<string> {
  const powershell = win32.join(process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return new Promise((resolve, reject) => execFile(
    powershell,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', WINDOWS_LOOKUP_COMMAND],
    { shell: false, encoding: 'utf8', timeout: 8000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, env: { ...process.env, MIRA_OPENER_TARGET: target } },
    (error, output) => error ? reject(error) : resolve(output),
  ))
}

function isAbsoluteWindowsApplicationPath(value: string) {
  return value.length <= MAX_APPLICATION_PATH
    && !/[\u0000-\u001f]/.test(value)
    && /\.exe$/i.test(value)
    && (/^[a-zA-Z]:[\\/]/.test(value) || /^\\\\[^\\/\s]+\\[^\\/\s]+/.test(value))
}

function parseWindowsOpeners(output: string): { defaultPath?: string; applications: Array<{ id: string; name: string }> } {
  let parsed: unknown
  try {
    parsed = JSON.parse(output.replace(/^\uFEFF/, '').trim())
  } catch {
    return { applications: [] }
  }
  if (!parsed || typeof parsed !== 'object') return { applications: [] }
  const document = parsed as { defaultPath?: unknown; applications?: unknown }
  const entries = Array.isArray(document.applications)
    ? document.applications
    : document.applications ? [document.applications] : []
  const applications: Array<{ id: string; name: string }> = []
  const seen = new Set<string>()
  for (const value of entries) {
    if (!value || typeof value !== 'object') continue
    const entry = value as { path?: unknown; name?: unknown }
    if (typeof entry.path !== 'string') continue
    const id = entry.path.trim()
    if (!isAbsoluteWindowsApplicationPath(id) || seen.has(id.toLowerCase())) continue
    seen.add(id.toLowerCase())
    const fallback = win32.basename(id).replace(/\.exe$/i, '')
    const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : fallback
    applications.push({ id, name })
    if (applications.length >= MAX_OPENERS) break
  }
  const defaultPath = typeof document.defaultPath === 'string' ? document.defaultPath.trim() : ''
  return { ...(defaultPath && isAbsoluteWindowsApplicationPath(defaultPath) ? { defaultPath } : {}), applications }
}

async function readWindowsOpeners(target: string) {
  try {
    return parseWindowsOpeners(await runWindowsLookup(target))
  } catch {
    return { applications: [] }
  }
}

async function attachWindowsIcons(applications: Array<{ id: string; name: string }>): Promise<HarnessSystemOpener[]> {
  return Promise.all(applications.map(async opener => {
    try {
      const image = await app.getFileIcon(opener.id, { size: 'normal' })
      if (image.isEmpty()) return opener
      const icon = image.resize({ width: 32, height: 32 }).toDataURL()
      return icon.startsWith('data:image/png;base64,') && icon.length <= MAX_ICON_BYTES ? { ...opener, icon } : opener
    } catch {
      return opener
    }
  }))
}

async function listWindowsOpeners(target: string): Promise<HarnessSystemOpeners> {
  const { defaultPath, applications: raw } = await readWindowsOpeners(target)
  const applications = await attachWindowsIcons(raw)
  const defaultOpener = defaultPath
    ? applications.find(opener => win32.normalize(opener.id).toLowerCase() === win32.normalize(defaultPath).toLowerCase())
    : undefined
  return { ...(defaultOpener ? { default: defaultOpener } : {}), applications }
}

function launchWindowsApplication(executable: string, target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [target], { shell: false, windowsHide: true, detached: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

function isValidApplicationPath(value: string, platform: NodeJS.Platform) {
  if (typeof value !== 'string' || !value || value.length > MAX_APPLICATION_PATH || /[\u0000-\u001f]/.test(value)) return false
  if (platform === 'darwin') return value.startsWith('/')
  if (platform === 'win32') return isAbsoluteWindowsApplicationPath(value)
  return false
}

/** Mirrors the desktop "Open With" list: only applications the system reports for this exact file. */
export async function listHarnessSystemOpeners(workspacePath: string, path: string): Promise<HarnessSystemOpeners> {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return { applications: [] }
  const target = await resolveTarget(workspacePath, path)
  if (process.platform === 'win32') return listWindowsOpeners(target)
  return listMacOpeners(target)
}

export async function openHarnessWorkspaceInSystemApp(workspacePath: string, path: string, applicationPath: string, authorize: () => void = () => {}): Promise<void> {
  if (process.platform !== 'darwin' && process.platform !== 'win32') throw new Error('当前系统不支持系统打开方式')
  if (!isValidApplicationPath(applicationPath, process.platform)) throw new Error('打开方式无效')
  const target = await resolveTarget(workspacePath, path)
  authorize()
  if (process.platform === 'darwin') {
    try {
      const result = (await runScript('JavaScript', OPEN_SOURCE, [target, applicationPath])).trim()
      if (result !== 'ok') throw new Error('open failed')
    } catch {
      throw new Error('无法用所选应用打开，请确认应用仍然可用。')
    }
    return
  }
  try {
    const wanted = win32.normalize(applicationPath).toLowerCase()
    const { applications } = await readWindowsOpeners(target)
    const selected = applications.find(opener => win32.normalize(opener.id).toLowerCase() === wanted)
    if (!selected) throw new Error('open failed')
    await launchWindowsApplication(selected.id, target)
  } catch {
    throw new Error('无法用所选应用打开，请确认应用仍然可用。')
  }
}
