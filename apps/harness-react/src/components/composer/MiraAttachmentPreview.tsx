import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Tooltip from '@radix-ui/react-tooltip'
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactElement } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Download, FolderOpen, Image as ImageIcon, ImageOff, LoaderCircle, Minimize2, RotateCw, Video, X } from 'lucide-react'
import type { HarnessMessageAttachment } from '../../../../../src/config/harness'
import { isHarnessImageMediaType } from '../../../../../src/config/harness'
import { MiraBinaryAttachmentPreview } from './MiraBinaryAttachmentPreview'
import { workspaceEditorIcon } from '../../lib/workspace-editors'

export type MiraAttachmentPreviewAttachment = Omit<HarnessMessageAttachment, 'content' | 'mediaType'> & {
  content?: string
  mediaType?: string
  url?: string
  thumbnailUrl?: string
  previewUrl?: string
}

export type MiraAttachmentGalleryItem = {
  path: string; name: string; attachment?: MiraAttachmentPreviewAttachment; error?: string; onRetry?: () => void; source?: string
}

/** 文件操作只对工作区内的附件开放；冻结附件与外部绝对路径不暴露宿主路径。 */
export type MiraAttachmentFileActions = {
  openInPanel?: (path: string) => void
  revealInFolder?: (path: string) => Promise<unknown>
  saveCopy?: (path: string) => Promise<unknown>
  listOpeners?: (path: string) => Promise<MiraSystemOpeners>
  openWith?: (path: string, applicationPath: string) => Promise<unknown>
}

export type MiraSystemOpener = { id: string; name: string; icon?: string }
export type MiraSystemOpeners = { default?: MiraSystemOpener; applications: MiraSystemOpener[] }

const MIN_SCALE = 0.1
const MAX_SCALE = 2.28
const FIXED_SCALES = [0.25, 0.5, 1, 1.5, 2]
const WHEEL_SENSITIVITY = 0.0054
const WHEEL_DELTA_LIMIT = 240
const percentLabel = (scale: number) => `${Math.round(scale * 100)}%`
const GENERATED_SOURCE = 'Mira 生成的图片'
const USER_SOURCE = '用户附件'
function attachmentImageSources(value?: MiraAttachmentPreviewAttachment) {
  if (!value) return []
  if (value.content) return [`data:${value.mediaType};base64,${value.content}`]
  return [...new Set([value.url, value.previewUrl, value.thumbnailUrl].filter((src): src is string => Boolean(src)))]
}

function PreviewHint({ label, children, suspended = false }: { label: string; children: ReactElement; suspended?: boolean }) {
  const [open, setOpen] = useState(false)
  const pointer = useRef(false)
  useEffect(() => { if (suspended) setOpen(false) }, [suspended])
  // 预览打开时首个控件会获得焦点；只允许指针悬浮触发，避免自动弹出提示。
  return <Tooltip.Provider delayDuration={300}><Tooltip.Root open={open && !suspended} onOpenChange={next => { if (next && !pointer.current) return; setOpen(next) }}><Tooltip.Trigger asChild onPointerEnter={() => { pointer.current = true }} onPointerMove={() => { pointer.current = true }} onPointerLeave={() => { pointer.current = false }}>{children}</Tooltip.Trigger><Tooltip.Portal container={document.getElementById('root')}><Tooltip.Content className="mira-composer-hint mira-attachment-preview__hint" side="bottom" sideOffset={6}>{label}</Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>
}

export function MiraAttachmentPreview({ attachment, gallery, onSave, onClose, source, fileActions }: {
  attachment?: MiraAttachmentPreviewAttachment; gallery?: MiraAttachmentGalleryItem[]
  onSave?: (attachment: HarnessMessageAttachment) => Promise<unknown>; onClose: () => void
  source?: string; fileActions?: MiraAttachmentFileActions
}) {
  const [selection, setSelection] = useState<{ origin?: string; path?: string }>({})
  const [scale, setScale] = useState(1)
  const [natural, setNatural] = useState(false)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [imageState, setImageState] = useState<{ attachment: MiraAttachmentPreviewAttachment; attempt: number; failed: boolean }>()
  const [sourceState, setSourceState] = useState<{ path?: string; attempt?: number; index: number }>({ index: 0 })
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [actionError, setActionError] = useState('')
  const viewport = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const restoreFocus = useRef<HTMLElement | null>(null)
  const lifetime = useRef(0)
  const currentItem = useRef(attachment?.path)
  const drag = useRef<{ id: number; x: number; y: number; offset: typeof offset } | null>(null)
  const suppressClick = useRef(false)
  const viewRef = useRef({ scale: 1, natural: false })
  viewRef.current = { scale, natural }
  const imageMode = isHarnessImageMediaType(attachment?.mediaType)
  const videoMode = Boolean(attachment?.mediaType?.startsWith('video/'))
  const binaryMode = Boolean(attachment?.mediaType && !imageMode)
  const items = imageMode && gallery?.length ? gallery : attachment ? [{ path: attachment.path, name: attachment.name, attachment }] : []
  const selectedPath = selection.origin === attachment?.path ? selection.path : attachment?.path
  const index = Math.max(0, items.findIndex(item => item.path === selectedPath))
  const item = items[index]
  const value = item?.attachment
  const imageSources = attachmentImageSources(value)
  const sourceIndex = sourceState.path === item?.path && sourceState.attempt === attempt ? Math.min(sourceState.index, Math.max(0, imageSources.length - 1)) : 0
  const imageSrc = imageSources[sourceIndex]
  const placeholderSrc = value?.thumbnailUrl && value.thumbnailUrl !== imageSrc ? value.thumbnailUrl : undefined
  const decoded = Boolean(value && imageState?.attachment === value && imageState.attempt === attempt && !imageState.failed)
  const decodeError = Boolean(value && imageState?.attachment === value && imageState.attempt === attempt && imageState.failed)
  // 冻结附件（mira-attachment:）与外部绝对路径不在工作区内，不提供文件操作。
  const workspaceFile = Boolean(item && !item.path.startsWith('mira-attachment:') && !item.path.startsWith('/') && !item.path.includes('\\') && !/^[a-z]:/i.test(item.path))
  const canOpenInPanel = Boolean(workspaceFile && fileActions?.openInPanel)
  const canReveal = Boolean(workspaceFile && fileActions?.revealInFolder)
  const canSaveCopy = Boolean(workspaceFile && fileActions?.saveCopy)
  const canOpenWith = Boolean(workspaceFile && fileActions?.listOpeners && fileActions?.openWith)
  const [openers, setOpeners] = useState<MiraSystemOpeners>()
  const [openersLoading, setOpenersLoading] = useState(false)
  const [openersError, setOpenersError] = useState('')
  const [openWithMenu, setOpenWithMenu] = useState(false)
  const [categoryMenu, setCategoryMenu] = useState(false)
  currentItem.current = item?.path
  const releaseDrag = () => {
    const id = drag.current?.id, canvas = viewport.current
    drag.current = null
    if (id !== undefined && canvas?.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }
  const fitView = () => { releaseDrag(); viewRef.current = { scale: 1, natural: false }; setNatural(false); setScale(1); setOffset({ x: 0, y: 0 }) }
  const applyRatio = (next: number) => {
    const value = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(next * 1000) / 1000))
    viewRef.current = { scale: value, natural: true }
    setNatural(true); setScale(value)
    setOffset(previous => clamp(previous, value))
  }
  const fittedRatio = () => {
    const bitmap = image.current
    return bitmap?.naturalWidth ? bitmap.offsetWidth / bitmap.naturalWidth : 1
  }
  useEffect(() => {
    lifetime.current++; setSelection({}); setSaving(false)
    return () => { lifetime.current++; releaseDrag() }
  }, [attachment?.path])
  useEffect(() => { fitView(); setSaveError(''); setActionError('') }, [attachment?.path, item?.path])
  const clamp = (position: typeof offset, ratio: number) => {
    const canvas = viewport.current, bitmap = image.current
    if (!canvas || !bitmap) return { x: 0, y: 0 }
    const x = Math.max(0, (bitmap.offsetWidth * ratio - canvas.clientWidth) / 2)
    const y = Math.max(0, (bitmap.offsetHeight * ratio - canvas.clientHeight) / 2)
    return { x: Math.min(x, Math.max(-x, position.x)), y: Math.min(y, Math.max(-y, position.y)) }
  }
  useEffect(() => {
    const canvas = viewport.current
    if (!attachment || !canvas || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setOffset(previous => clamp(previous, viewRef.current.scale)))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [attachment?.path, item?.path])
  useEffect(() => { setOffset(previous => clamp(previous, scale)) }, [scale, natural])
  const navigate = (direction: number) => {
    if (items.length < 2) return
    setSelection({ origin: attachment?.path, path: items[(index + direction + items.length) % items.length].path })
    fitView()
  }
  // 原始尺寸的大图即使未缩放也会溢出视口，必须允许拖动。
  const canPan = (ratio: number) => {
    const canvas = viewport.current, bitmap = image.current
    if (!canvas || !bitmap || !viewRef.current.natural) return false
    return bitmap.offsetWidth * ratio > canvas.clientWidth || bitmap.offsetHeight * ratio > canvas.clientHeight
  }
  const runFileAction = (path: string, action?: (path: string) => Promise<unknown>) => {
    if (!action) return
    const version = lifetime.current
    setActionError('')
    void Promise.resolve().then(() => action(path)).catch(error => { if (lifetime.current === version && currentItem.current === path) setActionError(error instanceof Error ? error.message : '操作失败，请重试。') })
  }
  async function loadOpeners() {
    if (!item || !fileActions?.listOpeners) return
    const path = item.path, version = lifetime.current
    setOpenersLoading(true); setOpenersError('')
    try { const list = await fileActions.listOpeners(path); if (lifetime.current === version && currentItem.current === path) setOpeners(list) }
    catch (error) { if (lifetime.current === version && currentItem.current === path) setOpenersError(error instanceof Error ? error.message : '无法读取打开方式，请重试') }
    finally { if (lifetime.current === version && currentItem.current === path) setOpenersLoading(false) }
  }
  // 打开预览时即解析系统应用，主按钮才能直接显示默认打开方式。
  useEffect(() => { void loadOpeners() }, [attachment?.path, item?.path])
  useEffect(() => {
    const canvas = viewport.current
    if (!attachment || !canvas || typeof canvas.addEventListener !== 'function') return
    // React 把根容器上的 wheel 注册为 passive，onWheel 里 preventDefault 无效；这里用原生监听接管滚轮缩放。
    const onWheel = (event: WheelEvent) => {
      if (!imageMode || !decoded) return
      event.preventDefault()
      // 同一帧内的多次滚轮事件要立即叠加，不能等下一次渲染再读当前比例。
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1
      const delta = Math.max(-WHEEL_DELTA_LIMIT, Math.min(WHEEL_DELTA_LIMIT, event.deltaY * unit))
      const current = viewRef.current
      applyRatio((current.natural ? current.scale : fittedRatio()) * Math.exp(-delta * WHEEL_SENSITIVITY))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [attachment?.path, item?.path, imageMode, decoded])
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const closeOnBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (!imageMode || suppressClick.current) return
    const target = event.target as HTMLElement | null
    if (target?.closest?.('button, a, input, select, textarea, [contenteditable="true"], .mira-attachment-preview__actions, .mira-attachment-preview__notice, .mira-attachment-preview__save-error, .mira-attachment-preview__placeholder')) return
    if (target === image.current) return
    const rect = image.current?.getBoundingClientRect?.()
    if (rect && rect.width > 0 && rect.height > 0
      && event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom) return
    onClose()
  }
  if (!attachment) return null
  const zoomLabel = natural ? percentLabel(scale) : '适应窗口'
  const categoryLabel = videoMode ? '视频' : '图像'
  const itemSource = (entry?: MiraAttachmentGalleryItem) => ((entry ? entry.source : source) ? GENERATED_SOURCE : USER_SOURCE)
  const sources = [...new Set(items.map(entry => itemSource(entry)))]
  const defaultOpener = openers?.default
  const showCategory = imageMode || videoMode
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
    <Dialog.Portal container={document.getElementById('root')}>
      <Dialog.Overlay className={`mira-attachment-preview__overlay${imageMode ? ' mira-attachment-preview__overlay--gallery' : ''}`} />
      <Dialog.Content className={`mira-attachment-preview${imageMode ? ' mira-attachment-preview--gallery' : binaryMode ? ' mira-attachment-preview--binary' : ''}`} onOpenAutoFocus={() => { restoreFocus.current = document.activeElement as HTMLElement | null }} onCloseAutoFocus={event => {
        event.preventDefault(); if (restoreFocus.current?.isConnected) restoreFocus.current.focus()
      }} onPointerDown={() => { suppressClick.current = false }} onClick={closeOnBackdrop} onKeyDown={event => {
        if (!imageMode || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); navigate(event.key === 'ArrowLeft' ? -1 : 1) }
      }}>
        <div className={imageMode ? 'mira-attachment-preview__actions' : 'mira-attachment-preview__header'}>
          <Dialog.Title className={imageMode ? 'sr-only' : undefined}>{item?.name || attachment.name}</Dialog.Title>
          {showCategory && <DropdownMenu.Root modal={false} open={categoryMenu} onOpenChange={setCategoryMenu}>
            <PreviewHint label={itemSource(item)} suspended={categoryMenu}>
            <DropdownMenu.Trigger type="button" className="mira-attachment-preview__category" aria-label={`媒体分类：${categoryLabel}，${itemSource(item)}`}>
              {videoMode ? <Video size={16} aria-hidden="true" /> : <ImageIcon size={16} aria-hidden="true" />}
              <span>{categoryLabel}</span><ChevronDown size={14} aria-hidden="true" />
            </DropdownMenu.Trigger>
            </PreviewHint>
            <DropdownMenu.Portal container={document.getElementById('root')}>
              <DropdownMenu.Content align="start" sideOffset={6} className="harness-composer__menu mira-attachment-preview__source-menu" aria-label="媒体来源">
                {sources.map(entry => <div key={entry} className="mira-attachment-preview__source-item">{entry}</div>)}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>}
          {imageMode && <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger type="button" className="mira-attachment-preview__zoom-trigger" aria-label={`图片缩放：${zoomLabel}`} disabled={!decoded}>{zoomLabel}<ChevronDown size={14} aria-hidden="true" /></DropdownMenu.Trigger>
            <DropdownMenu.Portal container={document.getElementById('root')}>
              <DropdownMenu.Content align="end" sideOffset={6} className="harness-composer__menu mira-attachment-preview__zoom-menu">
                {FIXED_SCALES.map(value => <DropdownMenu.Item key={value} className="harness-composer__menu-item" onSelect={() => applyRatio(value)}>{percentLabel(value)}</DropdownMenu.Item>)}
                <DropdownMenu.Separator className="harness-composer__menu-separator" />
                <DropdownMenu.Item className="harness-composer__menu-item" onSelect={fitView}>缩放至适合窗口</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>}
          {canOpenWith && item && <div className="mira-attachment-preview__open">
            <PreviewHint label={defaultOpener ? `在 ${defaultOpener.name} 中打开` : '打开'} suspended={openWithMenu}>
              <button type="button" className="mira-attachment-preview__open-trigger" aria-label={defaultOpener ? `在 ${defaultOpener.name} 中打开` : '打开'} disabled={!defaultOpener} onClick={() => { if (defaultOpener && item) runFileAction(item.path, path => fileActions!.openWith!(path, defaultOpener.id)) }}>
                {defaultOpener && workspaceEditorIcon(defaultOpener.icon) ? <img src={workspaceEditorIcon(defaultOpener.icon)} width={16} height={16} alt="" aria-hidden="true" /> : null}
                <span>打开</span>
              </button>
            </PreviewHint>
            <DropdownMenu.Root modal={false} open={openWithMenu} onOpenChange={setOpenWithMenu}>
              <PreviewHint label="打开选项菜单" suspended={openWithMenu}>
                <DropdownMenu.Trigger type="button" className="mira-attachment-preview__open-menu-trigger" aria-label="打开选项菜单"><ChevronDown size={14} aria-hidden="true" /></DropdownMenu.Trigger>
              </PreviewHint>
            <DropdownMenu.Portal container={document.getElementById('root')}>
              <DropdownMenu.Content align="end" sideOffset={6} className="harness-composer__menu mira-attachment-preview__open-menu">
                {openersLoading && <DropdownMenu.Label className="harness-composer__menu-label">正在检测应用…</DropdownMenu.Label>}
                {(openers?.applications ?? []).map(opener => <DropdownMenu.Item key={opener.id} className="harness-composer__menu-item" onSelect={() => { if (item) runFileAction(item.path, path => fileActions!.openWith!(path, opener.id)) }}>{workspaceEditorIcon(opener.icon) ? <img src={workspaceEditorIcon(opener.icon)} width={16} height={16} alt="" aria-hidden="true" /> : <ImageIcon size={16} aria-hidden="true" />}<span>{opener.name}</span></DropdownMenu.Item>)}
                {openersError && <DropdownMenu.Item className="harness-composer__menu-item" onSelect={() => void loadOpeners()}><RotateCw size={16} aria-hidden="true" />重试检测应用</DropdownMenu.Item>}
                {!openersLoading && !openersError && !openers?.applications?.length && <DropdownMenu.Label className="harness-composer__menu-label">没有可用的系统应用</DropdownMenu.Label>}
                {fileActions?.revealInFolder && <>
                  <DropdownMenu.Separator className="harness-composer__menu-separator" />
                  <DropdownMenu.Item className="harness-composer__menu-item" onSelect={() => { if (item) runFileAction(item.path, fileActions.revealInFolder) }}><FolderOpen size={16} aria-hidden="true" />打开所在文件夹</DropdownMenu.Item>
                </>}
                {fileActions?.saveCopy && <DropdownMenu.Item className="harness-composer__menu-item" onSelect={() => { if (item) runFileAction(item.path, fileActions.saveCopy!) }}><Download size={16} aria-hidden="true" />另存为…</DropdownMenu.Item>}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>}
          {onSave && <PreviewHint label="保存附件"><button type="button" aria-label="保存附件" disabled={!value || saving || decodeError} onClick={() => {
            if (!value?.content || saving) return
            const version = lifetime.current, savedPath = item.path
            setSaving(true); setSaveError('')
            void onSave(value as HarnessMessageAttachment).catch(error => { if (lifetime.current === version && currentItem.current === savedPath) setSaveError(error instanceof Error ? error.message : '保存失败，请重试。') }).finally(() => { if (lifetime.current === version) setSaving(false) })
          }}>{saving ? <LoaderCircle size={18} className="animate-spin" /> : <Download size={18} />}</button></PreviewHint>}
          {canSaveCopy && item && <PreviewHint label="下载图片"><button type="button" aria-label="下载图片" onClick={() => runFileAction(item.path, fileActions!.saveCopy)}><Download size={18} /></button></PreviewHint>}
          {canReveal && !canOpenWith && item && <PreviewHint label="在文件夹中显示"><button type="button" aria-label="在文件夹中显示" onClick={() => runFileAction(item.path, fileActions!.revealInFolder)}><FolderOpen size={18} /></button></PreviewHint>}
          {canOpenInPanel && item && <PreviewHint label="在侧边面板打开"><button type="button" aria-label="在侧边面板打开" onClick={() => { fileActions!.openInPanel!(item.path); onClose() }}><Minimize2 size={18} /></button></PreviewHint>}
          <PreviewHint label="关闭附件预览"><Dialog.Close type="button" aria-label="关闭附件预览"><X size={18} /></Dialog.Close></PreviewHint>
        </div>
        <Dialog.Description className="sr-only">{imageMode ? '使用左右方向键切换图片，缩放后可拖动查看。' : binaryMode ? '已添加文件的原始内容预览' : '已添加文本附件的内容预览'}</Dialog.Description>
        {imageMode && items.length > 1 && <>
          <PreviewHint label="上一张图片（←）"><button type="button" className="mira-attachment-preview__previous" aria-label="上一张图片" onClick={() => navigate(-1)}><ArrowLeft size={18} /></button></PreviewHint>
          <PreviewHint label="下一张图片（→）"><button type="button" className="mira-attachment-preview__next" aria-label="下一张图片" onClick={() => navigate(1)}><ArrowRight size={18} /></button></PreviewHint>
        </>}
        <div className={`mira-attachment-preview__body${binaryMode ? ' mira-attachment-preview__body--binary' : ''}`} ref={viewport} onPointerDown={event => {
          if (!imageMode || !decoded || event.button !== 0 || !canPan(scale)) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset }
        }} onPointerMove={event => {
          const start = drag.current
          if (start?.id === event.pointerId) {
            if (Math.abs(event.clientX - start.x) > 2 || Math.abs(event.clientY - start.y) > 2) suppressClick.current = true
            setOffset(clamp({ x: start.offset.x + event.clientX - start.x, y: start.offset.y + event.clientY - start.y }, scale))
          }
        }} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={() => { drag.current = null }}>
          {imageMode ? item?.error || decodeError ? <div className="mira-attachment-preview__notice" role="alert"><ImageOff size={24} /><p>{item?.error || '图片无法解码，请重试或切换其他图片。'}</p><button type="button" onClick={() => { setImageState(undefined); setAttempt(previous => previous + 1); item?.onRetry?.() }}><RotateCw size={14} />重试</button></div>
            : value && imageSrc ? <>{placeholderSrc && !decoded && <img className="mira-attachment-preview__placeholder" src={placeholderSrc} alt="" aria-hidden="true" draggable={false} onError={event => { event.currentTarget.hidden = true }} />}<img key={`${item.path}:${attempt}:${sourceIndex}`} ref={image} src={imageSrc} alt={item.name} draggable={false} decoding="async" onLoad={() => { fitView(); setImageState({ attachment: value, attempt, failed: false }) }} onError={() => { if (sourceIndex + 1 < imageSources.length) setSourceState({ path: item.path, attempt, index: sourceIndex + 1 }); else setImageState({ attachment: value, attempt, failed: true }) }} className={natural ? 'is-natural' : undefined} style={{ visibility: decoded ? 'visible' : 'hidden', transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})` }} />{!decoded && <LoaderCircle size={24} className="mira-attachment-preview__loading animate-spin" aria-label="正在加载图片" />}</>
              : <LoaderCircle size={24} className="animate-spin" aria-label="正在读取图片" />
            : binaryMode && value ? <MiraBinaryAttachmentPreview key={value.path} attachment={value as HarnessMessageAttachment} /> : <pre>{value?.content}</pre>}
        </div>
        {imageMode && <span className="sr-only" role="status">第 {index + 1} 张，共 {items.length} 张图片</span>}
        {saveError && <p className="mira-attachment-preview__save-error" role="alert">{saveError}</p>}
        {actionError && <p className="mira-attachment-preview__save-error" role="alert">{actionError}</p>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
