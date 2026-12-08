import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Globe2, RefreshCw, TriangleAlert } from 'lucide-react'
import type { HarnessBrowserBounds, HarnessBrowserExclusionBounds, HarnessBrowserPresentation } from '../../../../../src/platform/firstPartyHarness'
import { readMiraBrowserPreference, type MiraBrowserPreference } from '../../../../../src/config/miraBrowserViewport'
import type { PilotController } from '../../state/pilot-state'
import type { WorkspaceHtmlSource } from '../../state/workspace-state'
import { normalizeMiraBrowserAddress } from '../../lib/mira-browser-address'
import { MiraBrowserToolbar } from './MiraBrowserToolbar'
import { MiraBrowserViewport, MiraBrowserViewportToolbar } from './MiraBrowserViewport'
import { useMiraBrowserPicker } from '../../hooks/useMiraBrowserPicker'
import type { MiraBrowserElementReference } from '../../../../../src/platform/miraBrowserPicker'

export interface MiraBrowserRequest { sessionId: string; browserId?: string; url: string }

function overlayBounds(element: HTMLElement): HarnessBrowserExclusionBounds {
  const rect = (element.closest<HTMLElement>('[data-radix-popper-content-wrapper]') ?? element).getBoundingClientRect(), radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius)
  return { x: Math.floor(rect.left), y: Math.floor(rect.top), width: Math.ceil(rect.width), height: Math.ceil(rect.height), ...(Number.isFinite(radius) && radius > 0 ? { radius: Math.min(64, Math.ceil(radius)) } : {}) }
}

export function MiraBrowserPanel({ controller, sessionId, browserId = 'browser', active, initialUrl, htmlSource, request, onRequestHandled, onUrlChange, onPageTitle, onPageFavicon, onSelectElement }: { controller: PilotController; sessionId?: string; browserId?: string; active: boolean; initialUrl: string; htmlSource?: WorkspaceHtmlSource; request?: MiraBrowserRequest; onRequestHandled: (request: MiraBrowserRequest) => void; onUrlChange: (url: string) => void; onPageTitle?: (title: string) => void; onPageFavicon?: (url: string | null) => void; onSelectElement?: (reference: MiraBrowserElementReference) => boolean }) {
  const [address, setAddress] = useState(initialUrl)
  const [url, setUrl] = useState(initialUrl)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [pageFailed, setPageFailed] = useState(false)
  const [errorCode, setErrorCode] = useState<number>()
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [overlayRects, setOverlayRects] = useState<HarnessBrowserExclusionBounds[]>([])
  const canPick = active && ready && !loading && !pageFailed && !modalOpen && !overlayRects.length && Boolean(onSelectElement)
  const picker = useMiraBrowserPicker(controller, sessionId, browserId, canPick, onSelectElement)
  const [preference, setPreference] = useState(() => readMiraBrowserPreference(null))
  const [preferencesReady, setPreferencesReady] = useState(false)
  const [preferenceError, setPreferenceError] = useState('')
  const [desktopZoom, setDesktopZoom] = useState(1)
  const geometryRef = useRef<HarnessBrowserPresentation | null>(null)
  const pendingPreference = useRef<MiraBrowserPreference | null>(null), preferenceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const savingPreference = useRef<Promise<void> | undefined>(undefined), preferenceRevision = useRef(0)
  const preferenceMounted = useRef(true)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const openedRef = useRef(false)
  const sessionEpochRef = useRef(0)
  const navigationRevisionRef = useRef(0)
  const observedAddressRevisionRef = useRef(0)
  const failedAddressRef = useRef(initialUrl)
  const liveRef = useRef({ sessionId, browserId, active, modalOpen, onUrlChange, onPageTitle, onPageFavicon })
  liveRef.current = { sessionId, browserId, active, modalOpen, onUrlChange, onPageTitle, onPageFavicon }
  const overlayRectsRef = useRef<HarnessBrowserExclusionBounds[]>([])
  overlayRectsRef.current = overlayRects
  const isCurrent = (epoch: number, id: string) => epoch === sessionEpochRef.current && liveRef.current.sessionId === id
  const flushPreference = async () => {
    clearTimeout(preferenceTimer.current); preferenceTimer.current = undefined
    const value = pendingPreference.current; pendingPreference.current = null
    if (!value) { await savingPreference.current; return }
    const revision = preferenceRevision.current
    const request = controller.setPreference('browser.viewport', value, true)
    savingPreference.current = request
    try { await request; if (preferenceMounted.current && revision === preferenceRevision.current) setPreferenceError('') }
    catch (cause) { if (preferenceMounted.current && revision === preferenceRevision.current) { pendingPreference.current ||= value; setPreferenceError('浏览器显示偏好保存失败，请重试。') } throw cause }
    finally { if (savingPreference.current === request) savingPreference.current = undefined }
  }
  const changePreference = (value: MiraBrowserPreference) => {
    setPreference(value); pendingPreference.current = value; preferenceRevision.current++
    clearTimeout(preferenceTimer.current)
    if (value.mode !== preference.mode || value.zoom !== preference.zoom) void flushPreference().catch(() => undefined)
    else preferenceTimer.current = setTimeout(() => void flushPreference().catch(() => undefined), 200)
  }
  useEffect(() => {
    preferenceMounted.current = true
    let current = true
    void controller.getPreference('browser.viewport').then(value => { if (current) setPreference(readMiraBrowserPreference(value)) }).catch(() => { if (current) setPreferenceError('浏览器显示偏好读取失败，暂时使用默认显示。') }).finally(() => { if (current) setPreferencesReady(true) })
    const unregister = controller.registerBeforeNavigation(flushPreference)
    return () => { current = false; preferenceMounted.current = false; unregister(); void flushPreference().catch(() => undefined) }
  }, [controller])
  const syncGeometry = (geometry: HarnessBrowserPresentation | null = geometryRef.current) => {
    const current = liveRef.current, epoch = sessionEpochRef.current
    if (!geometry || !current.sessionId || !current.active || current.modalOpen || !openedRef.current) return Promise.resolve()
    const id = current.sessionId
    const exclusions = [...document.querySelectorAll<HTMLElement>('.mira-full-view-host[data-mode="floating"], .mira-floating-toolbar, .mira-floating-answer')].filter(element => {
      const style = getComputedStyle(element)
      return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0 && element.getClientRects().length
    }).map(overlayBounds)
    return controller.setBrowserViewportFor(id, { ...geometry, exclusions: [...exclusions, ...overlayRectsRef.current] }, current.browserId).then(value => { if (isCurrent(epoch, id)) setDesktopZoom(value.desktopZoomFactor) })
  }
  const previousOverlayCount = useRef(0)
  useEffect(() => {
    if (!active) return
    const update = () => { void syncGeometry().catch(cause => { if (liveRef.current.active) setError(cause instanceof Error ? cause.message : '浏览器视图调整失败') }) }
    window.addEventListener('mira:full-view-geometry', update)
    if (overlayRects.length || previousOverlayCount.current) update()
    previousOverlayCount.current = overlayRects.length
    return () => window.removeEventListener('mira:full-view-geometry', update)
  }, [active, controller, sessionId, browserId, overlayRects])
  const bounds = (): HarnessBrowserBounds => {
    const rect = viewportRef.current?.getBoundingClientRect()
    return { x: Math.max(0, Math.round(rect?.left || 0)), y: Math.max(0, Math.round(rect?.top || 0)), width: Math.max(16, Math.round(rect?.width || 0)), height: Math.max(16, Math.round(rect?.height || 0)) }
  }
  useEffect(() => {
    const epoch = ++sessionEpochRef.current
    openedRef.current = false
    setUrl(initialUrl)
    setAddress(initialUrl)
    setError('')
    setCanGoBack(false)
    setCanGoForward(false)
    setLoading(false)
    setReady(false); setPageFailed(false); setErrorCode(undefined)
    failedAddressRef.current = initialUrl
    if (!sessionId) return
    const unsubscribe = controller.onBrowserEvent(event => {
      if (!isCurrent(epoch, sessionId) || (event.browserId ?? 'browser') !== browserId || event.sessionId !== sessionId) return
      if (event.url) { observedAddressRevisionRef.current++; setUrl(event.url); setAddress(event.url); liveRef.current.onUrlChange(event.url) }
      if (event.title) liveRef.current.onPageTitle?.(event.title)
      if (event.faviconUrl !== undefined) liveRef.current.onPageFavicon?.(event.faviconUrl)
      setCanGoBack(event.canGoBack)
      setCanGoForward(event.canGoForward)
      setLoading(event.loading)
      setReady(event.ready ?? Boolean(event.url))
      setPageFailed(Boolean(event.error)); setErrorCode(event.errorCode)
      if (event.error && event.url) failedAddressRef.current = event.url
      setError(event.error || '')
    })
    return () => { sessionEpochRef.current++; navigationRevisionRef.current++; unsubscribe(); if (openedRef.current) void controller.closeBrowserFor(sessionId, browserId).catch(() => undefined) }
  }, [controller, sessionId, browserId])
  useEffect(() => {
    if (!active) { setModalOpen(false); setOverlayRects([]); return }
    const root = document.getElementById('root')
    if (!root) return
    const selector = '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], [data-mira-browser-context-details]'
    const update = () => {
      const viewport = viewportRef.current?.getBoundingClientRect()
      let modal = false
      const rects: HarnessBrowserExclusionBounds[] = []
      for (const element of root.querySelectorAll<HTMLElement>(selector)) {
        if (element.getAttribute('data-state') === 'closed' || element.closest('[aria-hidden="true"], [hidden]') || !element.getClientRects().length || element.contains(viewportRef.current)) continue
        // Modal surfaces block the whole app; local popups only cut away their intersecting area.
        const role = element.getAttribute('role')
        if (role === 'alertdialog' || role === 'dialog' && !element.closest('[data-radix-popper-content-wrapper]') && element.getAttribute('aria-modal') !== 'false') { modal = true; continue }
        const rect = element.getBoundingClientRect()
        if (viewport && rect.left < viewport.right && rect.right > viewport.left && rect.top < viewport.bottom && rect.bottom > viewport.top) rects.push(overlayBounds(element))
      }
      setModalOpen(modal)
      setOverlayRects(current => current.length === rects.length && current.every((value, index) => value.x === rects[index].x && value.y === rects[index].y && value.width === rects[index].width && value.height === rects[index].height && value.radius === rects[index].radius) ? current : rects)
    }
    update()
    let frame = requestAnimationFrame(update)
    const observer = new MutationObserver(records => {
      // Streaming text is unrelated to overlay visibility; only inspect changed overlay subtrees.
      if (records.some(record => record.type === 'attributes'
        ? record.target instanceof Element && (record.target.matches(selector) || Boolean(record.target.querySelector(selector)))
        : [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches(selector) || Boolean(node.querySelector(selector)))))) {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(update)
      }
    })
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'data-state', 'aria-hidden', 'hidden', 'style'] })
    window.addEventListener('resize', update)
    root.addEventListener('scroll', update, true)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', update); root.removeEventListener('scroll', update, true) }
  }, [active])
  useEffect(() => {
    if (!active || !sessionId || !preferencesReady) return
    const requested = request?.sessionId === sessionId && (request.browserId ?? 'browser') === browserId ? request : undefined
    if (requested) {
      onRequestHandled(requested)
      void openAddress(requested.url)
    } else if (!openedRef.current) { if (htmlSource) void openHtmlSource(); else if (initialUrl) void openAddress(initialUrl) }
  }, [active, controller, initialUrl, sessionId, browserId, request, preferencesReady])
  useEffect(() => {
    if (!sessionId || !url) return
    const epoch = sessionEpochRef.current
    const visible = active && !modalOpen && !pageFailed
    let current = true
    void controller.controlBrowserFor(sessionId, visible ? 'show' : 'hide', browserId).then(() => {
      if (current && isCurrent(epoch, sessionId) && visible && liveRef.current.active && !liveRef.current.modalOpen) return syncGeometry()
    }).catch(cause => { if (current && isCurrent(epoch, sessionId)) setError(cause instanceof Error ? cause.message : '浏览器视图调整失败') })
    return () => { current = false }
  }, [active, modalOpen, pageFailed, controller, sessionId, browserId, url, ready])
  async function navigate(event?: FormEvent) {
    event?.preventDefault()
    if (!active || !sessionId || !address.trim()) return
    const value = normalizeMiraBrowserAddress(address)
    if (!value) { setError('请输入有效的 HTTP(S) 网页地址'); return }
    await openAddress(value)
  }
  async function openHtmlSource() {
    if (!sessionId || !htmlSource) return
    const epoch = sessionEpochRef.current, revision = ++navigationRevisionRef.current
    openedRef.current = true; setLoading(true); setError('')
    try {
      const value = await controller.getWorkspaceHtmlUrl('projectId' in htmlSource ? { projectId: htmlSource.projectId, rootPath: htmlSource.rootPath } : { sessionId: htmlSource.sessionId }, htmlSource.path)
      if (isCurrent(epoch, sessionId) && revision === navigationRevisionRef.current) await openAddress(value)
    } catch (cause) { if (isCurrent(epoch, sessionId) && revision === navigationRevisionRef.current) { setLoading(false); setPageFailed(true); setError(cause instanceof Error ? cause.message : 'HTML 文件打开失败，请重试') } }
  }
  async function openAddress(value: string) {
    if (!sessionId) return
    picker.cancel()
    const epoch = sessionEpochRef.current
    const requestSessionId = sessionId
    const revision = ++navigationRevisionRef.current
    const observedRevision = observedAddressRevisionRef.current
    failedAddressRef.current = value
    openedRef.current = true
    try {
      setError(''); setPageFailed(false); setErrorCode(undefined); setLoading(true); setAddress(value)
      const result = await controller.navigateBrowserFor(requestSessionId, value, bounds(), browserId, liveRef.current.active && !liveRef.current.modalOpen)
      if (!isCurrent(epoch, requestSessionId) || revision !== navigationRevisionRef.current) return
      setReady(true)
      await syncGeometry()
      // The bridge acknowledges the requested URL; guest events carry the actual redirected URL.
      if (observedRevision === observedAddressRevisionRef.current) { setUrl(result); liveRef.current.onUrlChange(result) }
      if (!liveRef.current.active || liveRef.current.modalOpen) void controller.controlBrowserFor(requestSessionId, 'hide', browserId).catch(() => undefined)
    } catch (cause) {
      if (isCurrent(epoch, requestSessionId) && revision === navigationRevisionRef.current) { setLoading(false); setPageFailed(true); setError(current => current || (cause instanceof Error ? cause.message : '浏览器地址无效')) }
    }
  }
  const control = (action: 'back' | 'forward' | 'reload' | 'devtools') => {
    if (!sessionId || !active || !ready || modalOpen && action !== 'devtools') return
    picker.cancel()
    if (action === 'reload' && pageFailed) { if (htmlSource) void openHtmlSource(); else void openAddress(failedAddressRef.current); return }
    const epoch = sessionEpochRef.current
    void controller.controlBrowserFor(sessionId, action, browserId).catch(cause => { if (isCurrent(epoch, sessionId)) setError(cause instanceof Error ? cause.message : '浏览器操作失败') })
  }
  const openExternal = () => {
    if (!sessionId || !active || !ready || pageFailed || !url) return
    const epoch = sessionEpochRef.current
    void controller.openBrowserExternalFor(sessionId, url, browserId).catch(cause => { if (isCurrent(epoch, sessionId)) setError(cause instanceof Error ? cause.message : '无法打开默认浏览器') })
  }
  const certificateError = errorCode !== undefined && errorCode >= -217 && errorCode <= -200
  return <div className="pilot-browser">
    <MiraBrowserToolbar address={address} loading={loading} ready={ready} canGoBack={canGoBack} canGoForward={canGoForward} canOpenExternal={ready && !pageFailed && Boolean(url)} onAddressChange={setAddress} onSubmit={event => void navigate(event)} onControl={control} onOpenExternal={openExternal} freeSize={preference.mode === 'free'} viewportReady={preferencesReady} onToggleFreeSize={() => changePreference({ ...preference, mode: preference.mode === 'free' ? 'normal' : 'free', zoom: 'fit' })} picking={picker.picking} canPick={canPick} onTogglePicker={() => void picker.toggle()} />
    {preference.mode === 'free' && <MiraBrowserViewportToolbar preference={preference} onChange={changePreference} />}
    {preferenceError && <p className="pilot-file-error" role="alert">{preferenceError}<button type="button" onClick={() => void flushPreference().catch(() => undefined)}>重试保存</button></p>}
    {error && !pageFailed && <p className="pilot-file-error" role="alert">{error}</p>}
    {picker.error && <p className="pilot-file-error" role="alert">{picker.error}</p>}
    <MiraBrowserViewport preference={preference} desktopZoom={desktopZoom} active={active && !modalOpen && !pageFailed && preferencesReady} viewportRef={viewportRef} onChange={changePreference} onGeometry={geometry => { geometryRef.current = geometry; const epoch = sessionEpochRef.current, id = sessionId; void syncGeometry(geometry).catch(cause => { if (id && isCurrent(epoch, id)) setError(cause instanceof Error ? cause.message : '浏览器尺寸调整失败') }) }}>
      {pageFailed ? <div className="pilot-browser__placeholder pilot-browser__placeholder--error"><TriangleAlert size={64} /><h3>{certificateError ? '网页证书验证失败' : '网页加载失败'}</h3><p role="alert">{error}</p>{certificateError && <p>请检查网站证书或本机时间后重试。</p>}<button type="button" onClick={() => { if (htmlSource) void openHtmlSource(); else void openAddress(failedAddressRef.current) }} disabled={!active || !sessionId || loading}><RefreshCw size={16} />重新加载</button></div>
        : !url && !loading && <div className="pilot-browser__placeholder"><Globe2 size={64} /><h3>浏览器</h3><p>{sessionId ? '输入网址并按回车开始浏览' : '请先选择一个任务'}</p></div>}
    </MiraBrowserViewport>
  </div>
}
