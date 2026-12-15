import { ArrowUpRight, Bot, Check, ChevronRight, CircleAlert, FilePlus2, FileText, FolderOpen, Globe2, Image as ImageIcon, ImagePlus, LoaderCircle, Monitor, Pencil, Search, Square, TerminalSquare, Wrench } from 'lucide-react'
import * as Collapsible from '@radix-ui/react-collapsible'
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { HarnessRunActivity, HarnessRunSummary, HarnessSubtask, ToolCallRecord } from '../../../../../src/config/harness'
import { isHarnessImageMediaType } from '../../../../../src/config/harness'
import { cn } from '../../lib/utils'
import { completedOperationCount } from './conversation-model'
import { useMiraConversationDetail, useMiraToolFilePath } from './MiraConversationDetails'
import { MiraToolFailure } from './MiraToolFailure'
import { MiraToolCommand } from './MiraToolCommand'
import { MiraToolDiff } from './MiraToolDiff'
import { miraToolDiffStats } from '../../lib/tool-diff'
import { isMiraExplorationTool } from '../../lib/tool-exploration'
import { MiraToolFileChip } from './MiraToolFileChip'
import { miraCommandExecutionStatus, miraRecordedCommand } from '../../lib/mira-command-presentation'
import { MiraAttachmentPreview } from '../composer/MiraAttachmentPreview'
import { MiraToolImagePreview } from './MiraToolImagePreview'
import { MiraAuroraCanvas } from './MiraAuroraCanvas'
import { MiraConversationContext } from './MiraConversationMessages'
import { useMiraImagePreview } from '../../hooks/useMiraImagePreview'
import type { MiraAttachmentPreviewAttachment } from '../composer/MiraAttachmentPreview'

const ROLE_LABELS: Record<HarnessSubtask['role'], string> = { explorer: '探索', reviewer: '审查', tester: '测试', implementer: '实现' }
const SUBTASK_STATUS: Partial<Record<HarnessSubtask['status'], string>> = {
  queued: '排队中', running: '执行中', stopping: '正在停止', completed: '已完成', failed: '失败', stopped: '已停止', timed_out: '已超时', turn_limit: '已达轮次上限', interrupted: '已中断',
}

function formatDuration(ms: number) {
  if (!ms || ms < 1000) return `${Math.max(0, Math.round(ms / 100) / 10)}s`
  const total = Math.round(ms / 1000)
  if (total < 60) return `${total}s`
  return `${Math.floor(total / 60)}m${total % 60}s`
}

function statusDotClass(status: string) {
  if (status === 'running') return 'bg-amber-400'
  if (status === 'completed' || status === 'ok') return 'bg-emerald-400'
  if (status === 'failed') return 'bg-red-400'
  return 'bg-foreground-subtlest'
}

/**
 * 消息内运行轨迹：运行中是一条轻量 live 行，结束折叠为一行摘要，
 * 点开才展开计划步骤 / 活动列表 / 子任务 / 用量。
 */
export function RunProgressCard({ run, running, waiting = false, tools = [], summaryOnly = false, onStopSubtask, onOpenFile, onOpenCommand, onOpenProgress, onOpenSubtask }: { run: HarnessRunSummary; running: boolean; waiting?: boolean; tools?: ToolCallRecord[]; summaryOnly?: boolean; onStopSubtask?: (subtaskId: string) => Promise<void>; onOpenFile?: (path: string) => void; onOpenCommand?: (runId: string, toolId: string) => void; onOpenProgress?: () => void; onOpenSubtask?: (subtaskId: string) => void }) {
  const planSteps = run.activities.filter(activity => activity.kind === 'plan')
  const toolActivities = summaryOnly ? [] : run.activities.filter(activity => activity.kind !== 'plan')
  const visibleTools = summaryOnly ? [] : tools
  const subtasks = run.subtasks || []
  const failedCount = run.activities.filter(activity => activity.status === 'failed').length + subtasks.filter(subtask => ['failed', 'timed_out', 'turn_limit', 'interrupted'].includes(subtask.status)).length
  const completedCount = completedOperationCount(run)
  const totalOps = run.activities.length + subtasks.length
  const usage = run.usage?.total
  const hasBody = planSteps.length > 0 || toolActivities.length > 0 || subtasks.length > 0 || visibleTools.length > 0 || Boolean(usage?.totalTokens)

  if (running) {
    const current = run.activities.find(activity => activity.status === 'running')
    return <div className="mt-2 rounded-xl bg-background-alt px-3 py-2.5 text-ui-sm text-foreground-subtle">
      <div className="flex items-center gap-2 text-foreground">
        {waiting ? <CircleAlert size={13} /> : <LoaderCircle size={13} className="animate-spin text-brand" />}
        <span>{waiting ? '等待确认后继续' : (!summaryOnly && current?.label) || '正在处理…'}</span>
        {!summaryOnly && !waiting && current?.detail && <small className="min-w-0 truncate text-foreground-subtle">{current.detail}</small>}
      </div>
      {visibleTools.length > 0 && <div className="mira-tool-records" aria-label="正在执行的工具">{visibleTools.map(tool => <ToolRecord key={tool.id} tool={tool} onOpenFile={onOpenFile} onOpenCommand={onOpenCommand} />)}</div>}
      {hasBody && <details className="mt-1.5">
        <summary className="inline-flex cursor-pointer list-none select-none items-center gap-1.5 text-ui-xs hover:text-foreground">查看过程<ChevronRight size={13} className="mira-run-chevron" aria-hidden="true" /></summary>
        <RunBody planSteps={planSteps} toolActivities={toolActivities} subtasks={subtasks} tools={[]} usage={usage} onStopSubtask={onStopSubtask} onOpenSubtask={onOpenSubtask} />
      </details>}
      {onOpenProgress && <button type="button" className="mira-run-open" onClick={onOpenProgress}>查看调用轨迹<ArrowUpRight size={12} aria-hidden="true" /></button>}
    </div>
  }
  const state = run.status === 'failed' ? 'failed' : run.status === 'stopped' ? 'stopped' : totalOps > completedCount ? 'partial' : 'completed'
  return <div className="mt-2 text-ui-sm text-foreground-subtle"><details>
    <summary className="inline-flex cursor-pointer list-none select-none items-center gap-1.5 hover:text-foreground">
      {state === 'completed' ? <Check size={13} className="text-emerald-400" /> : state === 'stopped' ? <Square size={13} className="text-foreground-subtlest" /> : <CircleAlert size={13} className={state === 'failed' ? 'text-red-400' : 'text-foreground-subtlest'} />}
      <span>{state === 'failed' ? '运行失败' : state === 'stopped' ? '已停止' : state === 'partial' ? '部分操作未完成' : '已完成'}{totalOps > 0 ? ` ${completedCount}/${totalOps} 项操作` : ''}{run.durationMs > 0 ? ` · ${formatDuration(run.durationMs)}` : ''}</span>
      {failedCount > 0 && <em className="text-xs not-italic text-red-400">{failedCount} 项异常</em>}
      <ChevronRight size={13} className="mira-run-chevron" aria-hidden="true" />
    </summary>
    {run.error && <p className="mt-1.5 text-red-400" role="alert">{run.error}</p>}
    {hasBody && <RunBody planSteps={planSteps} toolActivities={toolActivities} subtasks={subtasks} tools={visibleTools} usage={usage} onStopSubtask={onStopSubtask} onOpenFile={onOpenFile} onOpenCommand={onOpenCommand} onOpenSubtask={onOpenSubtask} />}
  </details>{onOpenProgress && <button type="button" className="mira-run-open" onClick={onOpenProgress}>查看调用轨迹<ArrowUpRight size={12} aria-hidden="true" /></button>}</div>
}

function RunBody({ planSteps, toolActivities, subtasks, tools, usage, onStopSubtask, onOpenFile, onOpenCommand, onOpenSubtask }: {
  planSteps: HarnessRunActivity[]
  toolActivities: HarnessRunActivity[]
  subtasks: HarnessSubtask[]
  tools: ToolCallRecord[]
  usage?: { totalTokens: number; cost?: { priced: boolean; total: number; currency: string } }
  onStopSubtask?: (subtaskId: string) => Promise<void>
  onOpenFile?: (path: string) => void
  onOpenCommand?: (runId: string, toolId: string) => void
  onOpenSubtask?: (subtaskId: string) => void
}) {
  return <div className="mt-2 grid gap-2.5 rounded-xl bg-background-alt px-3 py-2.5">
    {planSteps.length > 0 && <ol className="grid list-decimal gap-1 pl-4">{planSteps.map(step => <li key={step.id} className={cn('flex items-center gap-1.5', step.status === 'completed' && 'text-foreground-subtle')}><span className={cn('size-1.5 shrink-0 rounded-full', statusDotClass(step.status))} />{step.label}</li>)}</ol>}
    {toolActivities.length > 0 && <div className="grid gap-1.5">{toolActivities.map(activity => <div key={activity.id} className="grid grid-cols-[8px_minmax(0,1fr)_auto] items-start gap-1.5">
      <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', statusDotClass(activity.status))} />
      <div className="flex min-w-0 items-baseline gap-1.5">
        {activity.status === 'running' && <LoaderCircle size={11} className="shrink-0 animate-spin text-brand" />}
        <strong className="truncate font-medium text-foreground">{activity.label}</strong>
        {activity.detail && <small className="truncate text-foreground-subtle">{activity.detail}</small>}
      </div>
      {activity.status !== 'running' && activity.completedAt && <small className="text-foreground-subtlest">{formatDuration(activity.completedAt - activity.startedAt)}</small>}
    </div>)}</div>}
    {tools.length > 0 && <div className="mira-tool-records" aria-label="本轮工具调用">{tools.map(tool => <ToolRecord key={tool.id} tool={tool} onOpenFile={onOpenFile} onOpenCommand={onOpenCommand} />)}</div>}
    {subtasks.length > 0 && <div className="grid gap-1.5">{subtasks.map(subtask => onOpenSubtask ? <MiraSubtaskRecord key={subtask.id} subtask={subtask} onOpen={() => onOpenSubtask(subtask.id)} onStop={onStopSubtask ? () => onStopSubtask(subtask.id) : undefined} /> : <details key={subtask.id}>
      <summary className="flex cursor-pointer list-none select-none items-center gap-1.5">
        <span className={cn('size-1.5 shrink-0 rounded-full', statusDotClass(subtask.status === 'completed' ? 'completed' : subtask.status === 'failed' ? 'failed' : subtask.status === 'running' || subtask.status === 'queued' ? 'running' : 'idle'))} />
        <strong className="font-medium text-foreground">{ROLE_LABELS[subtask.role]} · {SUBTASK_STATUS[subtask.status] || subtask.status}</strong>
        <small className="min-w-0 truncate text-foreground-subtle">{subtask.task}</small>
        <ChevronRight size={13} className="mira-run-chevron shrink-0" aria-hidden="true" />
        {(subtask.status === 'running' || subtask.status === 'queued') && onStopSubtask && <button type="button" aria-label="停止子任务" title="停止子任务" className="ml-auto flex size-5 items-center justify-center rounded border border-border bg-card text-foreground-subtle hover:border-red-400 hover:text-red-400" onClick={event => { event.preventDefault(); event.stopPropagation(); void onStopSubtask(subtask.id) }}><Square size={11} /></button>}
      </summary>
      <div className="ml-3.5 mt-1.5 grid gap-1.5">
        {subtask.files && subtask.files.length > 0 && <p className="break-all text-ui-xs">文件范围：{subtask.files.map(file => file.path).join('、')}</p>}
        {subtask.report && <pre className="max-h-40 overflow-auto rounded-md border border-border bg-card p-2 text-ui-xs whitespace-pre-wrap break-all">{subtask.report}</pre>}
        {subtask.error && <p className="text-red-400">{subtask.error.message}</p>}
      </div>
    </details>)}</div>}
    {usage?.totalTokens ? <p className="text-ui-xs text-foreground-subtlest">token {usage.totalTokens}{usage.cost?.priced ? ` · ${usage.cost.total.toFixed(4)} ${usage.cost.currency}` : ''}</p> : null}
  </div>
}

/** The parent conversation uses a summary action; child details live in a side tab. */
export function MiraSubtaskRecord({ subtask, onOpen, onStop }: { subtask: HarnessSubtask; onOpen: () => void; onStop?: () => Promise<void> }) {
  const stoppable = subtask.status === 'running' || subtask.status === 'queued'
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState<string>()
  const live = useRef({ id: subtask.id, mounted: false, pending: undefined as object | undefined })
  live.current.id = subtask.id
  useEffect(() => { live.current.mounted = true; return () => { live.current.mounted = false } }, [])
  useEffect(() => { live.current.pending = undefined; setStopping(false); setStopError(undefined) }, [subtask.id])
  const stop = async () => {
    if (!stoppable || !onStop || live.current.pending) return
    const request = {}, id = subtask.id
    live.current.pending = request
    setStopping(true); setStopError(undefined)
    try { await onStop() } catch (failure) {
      if (live.current.mounted && live.current.id === id && live.current.pending === request) setStopError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (live.current.mounted && live.current.id === id && live.current.pending === request) { live.current.pending = undefined; setStopping(false) }
    }
  }
  const error = stopError ?? subtask.error?.message
  return <div className="mira-subtask-record" data-subtask-id={subtask.id}>
    <Bot size={16} aria-hidden="true" />
    <button type="button" className="mira-subtask-open" onClick={onOpen} aria-label={`打开${ROLE_LABELS[subtask.role]}子任务活动`} title={subtask.task}><strong className="mira-agent-name" data-mira-agent-color={subtask.agentColor} title={subtask.agentName}>{subtask.agentName || `${ROLE_LABELS[subtask.role]}智能体`}</strong><span>{subtask.task}</span><ArrowUpRight size={13} aria-hidden="true" /></button>
    <small>{error ? <MiraToolFailure error={error} /> : SUBTASK_STATUS[subtask.status] || subtask.status}</small>
    {stoppable && onStop && <button type="button" className="mira-tool-record-action" disabled={stopping} aria-busy={stopping} aria-label="停止子任务" title="停止子任务" onClick={() => void stop()}>{stopping ? <LoaderCircle size={12} className="animate-spin" aria-hidden="true" /> : <Square size={12} aria-hidden="true" />}</button>}
  </div>
}

const TOOL_PRESENTATION = {
  read: { label: '读取', icon: FileText }, edit: { label: '编辑', icon: Pencil }, write: { label: '写入', icon: FilePlus2 },
  list_files: { label: '列出文件', icon: FolderOpen }, bash: { label: '终端', icon: TerminalSquare },
  web_fetch: { label: '抓取网页', icon: Globe2 }, web_search: { label: '网页搜索', icon: Search },
  delegate_task: { label: '委派子任务', icon: Bot }, list_tasks: { label: '查看子任务', icon: Bot },
  wait_for_tasks: { label: '等待子任务', icon: Bot }, stop_tasks: { label: '停止子任务', icon: Square },
}

export function ToolRecord({ tool, onOpenFile, onOpenCommand, hideIcon = false }: { tool: ToolCallRecord; onOpenFile?: (path: string) => void; onOpenCommand?: (runId: string, toolId: string) => void; hideIcon?: boolean }) {
  const status = miraCommandExecutionStatus(tool)
  const commandError = tool.commandJob?.error ?? tool.error
  const [expanded, setExpanded] = useMiraConversationDetail(JSON.stringify(['tool', tool.runId, tool.subtaskId, tool.id]))
  const skipped = tool.tool === 'hook' && tool.status === 'cancelled' && Boolean(tool.skipReason)
  const label = skipped ? '已跳过' : status === 'running' ? '执行中' : status === 'ok' ? '已完成' : status === 'failed' ? '失败' : status === 'cancelled' ? '已取消' : '等待确认'
  const presentation = TOOL_PRESENTATION[tool.tool as keyof typeof TOOL_PRESENTATION]
  const toolLabel = tool.computerUse?.action ?? (tool.imageRef ? '查看图片' : undefined) ?? presentation?.label ?? tool.label ?? tool.tool
  const Icon = tool.computerUse ? Monitor : tool.imageRef ? ImageIcon : presentation?.icon ?? Wrench
  const lightweight = tool.tool !== 'bash' && isMiraExplorationTool(tool)
  const kindLabel = tool.tool === 'bash' && status === 'running' ? tool.commandJob?.mode === 'background' ? '后台运行中' : '正在执行' : status === 'running' && lightweight ? ({ read: '读取中', list_files: '查询目录', web_search: '搜索中', web_fetch: '抓取中' }[tool.tool] ?? toolLabel) : toolLabel
  const displayTarget = tool.computerUse?.target ?? (tool.tool === 'bash' ? miraRecordedCommand(tool) : tool.target)
  const filePath = useMiraToolFilePath(tool.target)
  const file = ['read', 'edit', 'write'].includes(tool.tool) && tool.target
  const fileDiff = ['edit', 'write'].includes(tool.tool) ? tool.diff : undefined
  const changes = useMemo(() => fileDiff ? miraToolDiffStats(fileDiff) : undefined, [fileDiff])
  const payload = <>
    {tool.input && <section className="mira-tool-payload" aria-label="工具输入" data-tool-payload="input"><strong>输入</strong><pre data-mira-selectable="tool" data-mira-selection-region={`${tool.id}:input`}>{tool.input.text}</pre>{tool.input.truncated && <p className="mira-payload-truncated" role="note">输入超过记录上限，仅显示已记录部分。</p>}</section>}
    {tool.output && <section className="mira-tool-payload" aria-label="工具输出" data-tool-payload="output"><strong>输出</strong><pre data-mira-selectable="tool" data-mira-selection-region={`${tool.id}:output`}>{tool.output.text}</pre>{tool.output.truncated && <p className="mira-payload-truncated" role="note">输出超过记录上限，仅显示已记录部分。</p>}</section>}
  </>
  const summary = <div role={lightweight ? undefined : 'button'} tabIndex={lightweight ? undefined : 0} className={cn('mira-tool-summary', lightweight && 'mira-tool-summary--lightweight', !displayTarget && 'mira-tool-summary--no-target', tool.tool === 'bash' && expanded && 'mira-tool-summary--command-open')} data-tool-record-toggle={lightweight ? undefined : true} aria-label={lightweight ? undefined : `${expanded ? '收起' : '展开'}${toolLabel}详情`} onKeyDown={event => {
      if (lightweight) return
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.currentTarget.click() }
    }}>
      {!hideIcon && <Icon size={16} aria-hidden="true" />}<strong title={toolLabel}>{kindLabel}</strong>
      {file ? <MiraToolFileChip path={filePath ?? tool.target!} onOpen={filePath && onOpenFile ? () => onOpenFile(filePath) : undefined} /> : tool.tool !== 'bash' || !expanded ? <span title={displayTarget}>{displayTarget}</span> : null}
      {changes && <span className="mira-tool-change-count" aria-label={`记录变更新增 ${changes.added} 行，删除 ${changes.removed} 行`}><b>+{changes.added}</b><b>−{changes.removed}</b></span>}
      {status !== 'ok' && !((lightweight || tool.tool === 'bash') && status === 'running') && <small>{status === 'failed' && commandError ? <MiraToolFailure key={JSON.stringify([tool.id, commandError])} error={commandError} /> : status === 'cancelled' && tool.commandJob ? '已停止' : label}</small>}
      {tool.tool === 'bash' && tool.runId && onOpenCommand && <button type="button" className="mira-tool-record-action" aria-label="在右侧查看命令输出" title="在右侧查看命令输出" onClick={event => { event.stopPropagation(); onOpenCommand(tool.runId!, tool.id) }}><ArrowUpRight size={14} aria-hidden="true" /></button>}
      {lightweight ? <Collapsible.Trigger asChild><button type="button" className="mira-tool-record-action" data-tool-record-toggle aria-label={`${expanded ? '收起' : '查看'}${toolLabel}调用记录`} title={`${expanded ? '收起' : '查看'}调用记录`}><ChevronRight size={14} className="mira-tool-chevron" aria-hidden="true" /></button></Collapsible.Trigger> : <ChevronRight size={16} className="mira-tool-chevron" aria-hidden="true" />}
    </div>
  return <Collapsible.Root className="mira-tool-record" open={expanded} onOpenChange={setExpanded} data-tool-call-id={tool.id} data-tool-status={status}>
    {tool.tool === 'generate_image' && status === 'running' && <GeneratedImageLoading />}
    {lightweight ? summary : <Collapsible.Trigger asChild>{summary}</Collapsible.Trigger>}
    {tool.tool === 'generate_image' && tool.image && <ImageToolPreview image={tool.image} />}
    {tool.imageRef && status === 'ok' && expanded && <MiraToolImagePreview imageRef={tool.imageRef} />}
    {expanded && <Collapsible.Content className="mira-tool-content">{tool.tool === 'bash' ? <MiraToolCommand key={JSON.stringify([tool.runId, tool.id])} tool={tool} /> : <>
      {tool.computerUse?.steps?.length ? <section className="mira-tool-payload" aria-label="电脑操作步骤"><strong>操作步骤（计划顺序，执行结果见输出）</strong><ol className="list-decimal pl-5">{tool.computerUse.steps.map((step, index) => <li key={index}>{step}</li>)}</ol></section> : null}
      {fileDiff ? <><MiraToolDiff diff={fileDiff} path={filePath ?? tool.target} identity={JSON.stringify([tool.runId, tool.id])} />{(tool.input || tool.output) && <details className="mira-command-parameters mt-2"><summary>查看调用记录</summary>{payload}</details>}</> : <>{tool.target && <p className="mira-tool-target">{tool.target}</p>}{payload}</>}
      {tool.error && <p role={tool.status === 'cancelled' ? undefined : 'alert'} className={tool.status === 'cancelled' ? 'text-foreground-subtle' : 'mira-tool-error'}>{tool.error}</p>}
      {skipped && <p role="status" className="text-foreground-subtle">{tool.skipReason}</p>}
      {tool.diff && !fileDiff && <section className="mira-tool-payload" aria-label="工具变更"><strong>变更</strong><pre data-mira-selectable="tool" data-mira-selection-region={`${tool.id}:diff`}>{tool.diff}</pre></section>}
      {!tool.output && !tool.diff && !tool.error && !skipped && <p>{tool.status === 'running' ? '工具正在执行。' : tool.status === 'waiting-confirm' ? '等待权限确认。' : tool.status === 'cancelled' ? '工具调用已取消，未记录执行结果。' : tool.status === 'failed' ? '工具执行失败，当前记录未提供错误详情。' : '工具执行已完成，当前记录未提供输出详情。'}</p>}
    </>}</Collapsible.Content>}
  </Collapsible.Root>
}

export function ImageToolPreview({ image, onLoad, onError, loading, errorClassName = 'mira-tool-error' }: {
  image: { content?: string; mediaType?: string; path?: string }; onLoad?: () => void; onError?: () => void; loading?: ReactNode; errorClassName?: string
}) {
  const { controller, sessionId, active, openFile } = useContext(MiraConversationContext)
  const [open, setOpen] = useState(false)
  const callbacks = useRef({ onLoad, onError }); callbacks.current = { onLoad, onError }
  const remotePath = image.path
  const openPreview = sessionId && typeof controller?.openImageFor === 'function' ? (path: string) => controller.openImageFor(sessionId, path) : undefined
  const closePreview = typeof controller?.closeMedia === 'function' ? (id: string) => controller.closeMedia(id) : undefined
  const { key: remoteKey, preview: remote, error: remoteError } = useMiraImagePreview({
    active: Boolean(active && sessionId && remotePath && controller),
    path: remotePath,
    open: openPreview,
    close: closePreview,
  })
  const dataSource = useMemo(() => image.content ? `data:${isHarnessImageMediaType(image.mediaType) ? image.mediaType : 'image/png'};base64,${image.content}` : undefined, [image.content, image.mediaType])
  const contentVersion = useRef({ source: dataSource, value: 0 })
  if (contentVersion.current.source !== dataSource) contentVersion.current = { source: dataSource, value: contentVersion.current.value + 1 }
  const candidates = useMemo(() => {
    if (remote) return [...new Set([remote.thumbnailUrl, remote.previewUrl, remote.url, ...(dataSource ? [dataSource] : [])])]
    return dataSource ? [dataSource] : []
  }, [dataSource, remote])
  const sourceKey = JSON.stringify([remote ? remoteKey : 'data', remote?.id ?? null, contentVersion.current.value])
  const [sourceState, setSourceState] = useState<{ key: string; index: number; loaded: boolean; error?: string }>({ key: '', index: 0, loaded: false })
  const state = sourceState.key === sourceKey ? sourceState : { key: sourceKey, index: 0, loaded: false }
  const sourceIndex = Math.min(state.index, Math.max(0, candidates.length - 1))
  const source = candidates[sourceIndex]
  const hasContent = Boolean(image.content)
  const failure = state.error ?? (remoteError && !hasContent ? remoteError : undefined) ?? (!hasContent && !image.path ? '缺少图片路径，无法预览。' : undefined)
  useEffect(() => { if (remoteError && !hasContent) callbacks.current.onError?.() }, [remoteError, remoteKey, hasContent])
  useEffect(() => { if (!image.content && !image.path) callbacks.current.onError?.() }, [image.content, image.path])
  const path = image.path || remote?.path || 'generated-image'
  const mediaType = image.mediaType || remote?.mediaType || 'image/png'
  const attachment = useMemo<MiraAttachmentPreviewAttachment>(() => ({
    path, name: path.split(/[\\/]/).pop() || '生成的图片',
    ...(remote ? { mediaType: remote.mediaType, url: remote.url, thumbnailUrl: remote.thumbnailUrl, previewUrl: remote.previewUrl } : { mediaType, content: image.content ?? '' }),
  }), [path, mediaType, image.content, remote])
  // 生成图保存在工作区内，文件操作可以直接复用会话控制器。
  const fileActions = useMemo(() => sessionId && active ? {
    openInPanel: (target: string) => openFile(target),
    revealInFolder: (target: string) => controller.revealWorkspaceFile({ sessionId }, target),
    ...(controller.supportsWorkspaceFileCopy ? { saveCopy: (target: string) => controller.saveWorkspaceFileCopy({ sessionId }, target) } : {}),
    ...(controller.supportsSystemOpeners ? {
      listOpeners: (target: string) => controller.listSystemOpeners({ sessionId }, target),
      openWith: (target: string, applicationPath: string) => controller.openFileWithSystemApp({ sessionId }, target, applicationPath),
    } : {}),
  } : undefined, [controller, sessionId, active, openFile])
  if (failure) return <p className={errorClassName} role="alert">{failure}</p>
  if (!source) return <>{loading ?? <GeneratedImageLoading processing />}</>
  const loaded = state.loaded
  return <>{!loaded && (loading ?? <GeneratedImageLoading processing />)}<button type="button" className="mira-generated-image-card" aria-label="预览生成的图片" style={loaded ? undefined : { position: 'absolute', width: 1, height: 1, overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' }} onClick={() => setOpen(true)}><img src={source} alt="生成的图片" decoding="async" onLoad={() => { setSourceState({ key: sourceKey, index: sourceIndex, loaded: true }); callbacks.current.onLoad?.() }} onError={() => {
    if (sourceIndex + 1 < candidates.length) setSourceState({ key: sourceKey, index: sourceIndex + 1, loaded: false })
    else { setSourceState({ key: sourceKey, index: sourceIndex, loaded: false, error: '图片无法解码，请使用外部应用打开。' }); callbacks.current.onError?.() }
  }} /></button>{loaded && <MiraAttachmentPreview attachment={open ? attachment : undefined} source="Mira 生成的图片" fileActions={fileActions} onClose={() => setOpen(false)} />}</>
}

export function GeneratedImageLoading({ processing = false }: { processing?: boolean }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [auroraFailed, setAuroraFailed] = useState(false)
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  const settings = useMemo(() => ({
    colorStops: dark ? ['#4c6fff', '#8b5cf6', '#06b6d4'] : ['#6f9bff', '#a78bfa', '#67d4f0'],
    lightMode: !dark,
    speed: 2.0,
    brightness: dark ? 0.85 : 0.9,
    opacity: dark ? 1 : 0.8,
    processing,
  }), [dark, processing])
  return <div className="mira-generated-image-loading" role="status" data-processing={processing || undefined}>
    <div className="mira-generated-image-skeleton">
      {auroraFailed ? <><div className="mira-generated-image-clouds" /><div className="mira-generated-image-sheen" /></> : <MiraAuroraCanvas settings={settings} onUnavailable={() => setAuroraFailed(true)} />}
      <span className="mira-generated-image-caption"><ImagePlus size={14} aria-hidden="true" />{processing ? '图片已生成，正在处理…' : '正在生成图片…'}</span>
    </div>
  </div>
}
