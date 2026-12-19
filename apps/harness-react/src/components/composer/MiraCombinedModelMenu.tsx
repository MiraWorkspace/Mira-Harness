import { useEffect, useRef, useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { ChevronRight, Search } from 'lucide-react'
import { composerReasoningLevel, composerReasoningOptions } from '../../lib/model-reasoning'
import { ProviderLogo, type MiraModelOption } from './MiraModelMenu'
import { ComposerRollingLabel } from './ComposerRollingLabel'
import { ComposerThoughtSlider } from './ComposerThoughtSlider'

type Props = {
  open: boolean
  models: MiraModelOption[]
  selected?: MiraModelOption
  reasoningLevel: string
  disabled: boolean
  container?: HTMLElement | null
  shortcut: string
  onSelect: (model: MiraModelOption) => void
  onReasoning: (value: string) => void
  onManage: () => void
  onRequestClose: () => void
  onReturnFocus: () => void
  onEscapeKeyDown: (event: KeyboardEvent) => void
}

export function MiraCombinedModelMenu({ open, models, selected, reasoningLevel, disabled, container, shortcut, onSelect, onReasoning, onManage, onRequestClose, onReturnFocus, onEscapeKeyDown }: Props) {
  const [providerId, setProviderId] = useState(selected?.providerId ?? '')
  const [query, setQuery] = useState('')
  const [providersOpen, setProvidersOpen] = useState(false)
  const hoverOpen = useRef(false)
  const closeTimer = useRef<number | undefined>(undefined)
  const list = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(true)
  useEffect(() => {
    if (open) { setProviderId(selected?.providerId ?? models[0]?.providerId ?? ''); setQuery(''); restoreFocus.current = true }
    else setProvidersOpen(false)
  // Opening starts a new browsing session; changes to selection are handled by the selection event.
  }, [open])
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  const clearClose = () => window.clearTimeout(closeTimer.current)
  const deferClose = () => { clearClose(); closeTimer.current = window.setTimeout(() => { if (hoverOpen.current) setProvidersOpen(false) }, 180) }
  const providers = Array.from(new Map(models.map(model => [model.providerId, model])).values())
  const provider = providers.find(item => item.providerId === providerId)
  const filtered = models.filter(model => model.providerId === providerId && (model.modelName || model.modelId).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const choices = composerReasoningOptions(selected)
  const currentLevel = composerReasoningLevel(selected, reasoningLevel)
  const currentIndex = choices.findIndex(item => item.value === currentLevel)
  const currentLabel = currentIndex >= 0 ? choices[currentIndex]!.label : reasoningLevel || '未选择'
  const adjustable = choices.length > 1
  const currentGroup = selected?.providerId === providerId
  return <Popover.Portal container={container}><Popover.Content ref={content} align="end" side="top" sideOffset={4} collisionPadding={12} className="harness-composer__menu mira-combined-model" aria-label="选择模型与思考强度" onOpenAutoFocus={event => { event.preventDefault(); content.current?.focus() }} onEscapeKeyDown={onEscapeKeyDown} onInteractOutside={() => { restoreFocus.current = false }} onCloseAutoFocus={event => { event.preventDefault(); if (restoreFocus.current && !disabled) onReturnFocus() }}>
    <Popover.Root open={providersOpen} onOpenChange={value => { hoverOpen.current = false; setProvidersOpen(value) }}>
      <Popover.Trigger asChild><button type="button" className="mira-combined-model__provider" aria-label="选择模型供应商" disabled={disabled} onPointerEnter={event => { if (event.pointerType !== 'mouse') return; clearClose(); hoverOpen.current = true; setProvidersOpen(true) }} onPointerLeave={deferClose} onClick={event => { if (hoverOpen.current) { event.preventDefault(); hoverOpen.current = false } }}>
        {provider && <ProviderLogo {...provider} />}<span>{provider?.providerName ?? '选择供应商'}</span><ChevronRight size={16} />
      </button></Popover.Trigger>
      <Popover.Portal container={container}><Popover.Content className="harness-composer__menu mira-combined-model__providers" side="right" align="start" sideOffset={4} collisionPadding={12} aria-label="模型供应商" onPointerEnter={clearClose} onPointerLeave={deferClose} onOpenAutoFocus={event => { if (hoverOpen.current) event.preventDefault() }} onCloseAutoFocus={event => { if (hoverOpen.current) event.preventDefault() }}>
        <div className="mira-combined-model__provider-list" role="listbox" aria-label="模型供应商">
          {providers.map(item => <button type="button" role="option" aria-selected={item.providerId === selected?.providerId} key={item.providerId} className="mira-combined-model__provider-option" disabled={disabled} onClick={() => { setProviderId(item.providerId); setQuery(''); const model = models.find(candidate => candidate.providerId === item.providerId); if (model && item.providerId !== selected?.providerId) onSelect(model); setProvidersOpen(false) }}><ProviderLogo {...item} /><span>{item.providerName}</span>{item.providerId === selected?.providerId && <i className="mira-model-menu__dot" aria-hidden="true" />}</button>)}
          {!providers.length && <span className="harness-composer__menu-empty">暂无供应商</span>}
        </div>
        <div className="harness-composer__menu-separator" /><button type="button" className="mira-combined-model__manage" onClick={() => { restoreFocus.current = false; setProvidersOpen(false); onManage() }}>管理模型</button>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
    <div className="harness-composer__menu-separator" />
    <div className="mira-combined-model__search"><span>模型</span><Search size={15} /><input aria-label="搜索模型" placeholder="搜索模型..." value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'ArrowDown' && !event.nativeEvent.isComposing) { event.preventDefault(); list.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus() } }} /></div>
    <div ref={list} className="mira-model-menu__list" role="listbox" aria-label="模型" onKeyDown={event => { if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return; const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')); const index = buttons.indexOf(document.activeElement as HTMLButtonElement); const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length; if (buttons[next]) { event.preventDefault(); buttons[next].focus() } }}>
      {filtered.map(model => <button type="button" role="option" aria-selected={selected?.providerId === model.providerId && selected?.modelId === model.modelId} className="mira-combined-model__option" key={JSON.stringify([model.providerId, model.modelId])} disabled={disabled} onClick={() => { onSelect(model); onRequestClose() }}><span>{model.modelName || model.modelId}</span>{selected?.providerId === model.providerId && selected?.modelId === model.modelId && <i className="mira-model-menu__dot" aria-hidden="true" />}</button>)}
      {!filtered.length && <span className="harness-composer__menu-empty">{models.length ? '没有匹配的模型' : '请先在设置中配置模型'}</span>}
    </div>
    {choices.length > 0 && currentGroup && <><div className="harness-composer__menu-separator" /><div className="mira-combined-model__effort"><div><span>思考强度</span><strong data-max={adjustable && currentIndex === choices.length - 1 || undefined} data-fixed={!adjustable || undefined}><ComposerRollingLabel value={currentLabel} /></strong>{adjustable && <kbd>{shortcut}</kbd>}</div>{adjustable && <ComposerThoughtSlider key={`${selected.providerId}:${selected.modelId}:${choices.map(choice => choice.value).join(',')}`} choices={choices} value={currentLevel ?? ''} disabled={disabled} onChange={onReasoning} />}</div></>}
  </Popover.Content></Popover.Portal>
}
