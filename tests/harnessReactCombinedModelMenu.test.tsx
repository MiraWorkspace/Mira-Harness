// @vitest-environment happy-dom
import React, { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import * as Popover from '@radix-ui/react-popover'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { MiraCombinedModelMenu, } from '../apps/harness-react/src/components/composer/MiraCombinedModelMenu'
import { ComposerRollingLabel } from '../apps/harness-react/src/components/composer/ComposerRollingLabel'
import { ComposerThoughtSlider } from '../apps/harness-react/src/components/composer/ComposerThoughtSlider'
import { modelReasoningOptions } from '../src/config/modelEfforts'

let renderer: Root | undefined
const legacyChoices = modelReasoningOptions({ reasoning: true })
const sevenChoices = modelReasoningOptions({ reasoning: true, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] })
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(async () => { await act(async () => renderer?.unmount()); renderer = undefined; document.body.replaceChildren(); vi.unstubAllGlobals() })

it('rolls from the selected model to the open label', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  await act(async () => renderer!.render(<ComposerRollingLabel value="模型 中" />))
  await act(async () => renderer!.render(<ComposerRollingLabel value="选择模型" />))
  expect(node.querySelector('.mira-permission-roll__previous')?.textContent).toBe('模型 中')
  expect(node.querySelector('.mira-permission-roll__current')?.textContent).toBe('选择模型')
  expect(node.querySelector('[data-rolling]')).not.toBeNull()
})

it('keeps decorative slider layers out of pointer hit testing', async () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('apps/harness-react/src/styles/composer.css', 'utf8')
  document.head.append(style)
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value="medium" disabled={false} onChange={vi.fn()} />))
  const track = node.querySelector<HTMLElement>('.mira-thought-slider__track')!
  const input = node.querySelector<HTMLInputElement>('input')!
  expect(getComputedStyle(track).pointerEvents).toBe('none')
  expect(Number(getComputedStyle(input).zIndex)).toBeGreaterThan(0)
  style.remove()
})

it('drags continuously, commits discrete levels, and snaps on release', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const change = vi.fn()
  function View() {
    const [level, setLevel] = useState('low')
    return <ComposerThoughtSlider choices={legacyChoices} value={level} disabled={false} onChange={value => { change(value); setLevel(value) }} />
  }
  await act(async () => renderer!.render(<View />))
  const input = node.querySelector<HTMLInputElement>('input')!
  input.getBoundingClientRect = () => ({ left: 0, width: 200 } as DOMRect)
  input.setPointerCapture = vi.fn()
  const pointer = (type: string, clientX: number) => new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX })
  await act(async () => input.dispatchEvent(pointer('pointerdown', 72)))
  await act(async () => input.dispatchEvent(pointer('pointermove', 100)))
  expect(node.querySelector<HTMLElement>('.mira-thought-slider')!.style.getPropertyValue('--mira-thought-position')).toBe('0.5')
  expect(change).toHaveBeenLastCalledWith('medium')
  await act(async () => input.dispatchEvent(pointer('pointerup', 100)))
  expect(node.querySelector<HTMLElement>('.mira-thought-slider')!.style.getPropertyValue('--mira-thought-position')).toBe(String(2 / 3))
  expect(input.getAttribute('aria-valuetext')).toBe('中')
  await act(async () => input.dispatchEvent(pointer('pointerdown', 183)))
  expect(change).toHaveBeenLastCalledWith('high')
  await act(async () => input.dispatchEvent(pointer('pointerup', 183)))
  expect(node.querySelector('.mira-thought-slider')?.getAttribute('data-max')).toBe('true')
})

it.each([false, true])('shows the highest-level burst only when motion is enabled (reduced motion: %s)', async reduced => {
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: reduced } as MediaQueryList))
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  function View() {
    const [level, setLevel] = useState('low')
    return <ComposerThoughtSlider choices={legacyChoices} value={level} disabled={false} onChange={setLevel} />
  }
  await act(async () => renderer!.render(<View />))
  const input = node.querySelector<HTMLInputElement>('input')!
  input.getBoundingClientRect = () => ({ left: 0, width: 200 } as DOMRect)
  input.setPointerCapture = vi.fn()
  const pointer = (type: string, clientX: number) => new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX })
  await act(async () => input.dispatchEvent(pointer('pointerdown', 183)))
  expect(node.querySelector('[data-max]')).not.toBeNull()
  expect(node.querySelector('[data-testid="thought-burst"]')).toBeNull()
  await act(async () => input.dispatchEvent(pointer('pointerup', 183)))
  const firstBurst = node.querySelector('[data-testid="thought-burst"]')
  if (reduced) expect(firstBurst).toBeNull()
  else {
    expect(firstBurst?.children).toHaveLength(14)
    await act(async () => input.dispatchEvent(pointer('pointerdown', 72)))
    await act(async () => input.dispatchEvent(pointer('pointerup', 72)))
    await act(async () => input.dispatchEvent(pointer('pointerdown', 183)))
    await act(async () => input.dispatchEvent(pointer('pointerup', 183)))
    expect(node.querySelector('[data-testid="thought-burst"]')).not.toBe(firstBurst)
  }
  vi.restoreAllMocks()
})

it('waits for the thumb to settle before the highest-level burst', async () => {
  vi.useFakeTimers()
  vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: false } as MediaQueryList))
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  function View() {
    const [level, setLevel] = useState('low')
    return <ComposerThoughtSlider choices={legacyChoices} value={level} disabled={false} onChange={setLevel} />
  }
  await act(async () => renderer!.render(<View />))
  const input = node.querySelector<HTMLInputElement>('input')!
  input.getBoundingClientRect = () => ({ left: 0, width: 200 } as DOMRect)
  input.setPointerCapture = vi.fn()
  const pointer = (type: string) => new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: 165 })
  await act(async () => input.dispatchEvent(pointer('pointerdown')))
  await act(async () => input.dispatchEvent(pointer('pointerup')))
  expect(node.querySelector('[data-testid="thought-burst"]')).toBeNull()
  await act(async () => vi.advanceTimersByTime(460))
  expect(node.querySelector('[data-testid="thought-burst"]')).not.toBeNull()
  vi.useRealTimers(); vi.restoreAllMocks()
})

it('keeps all four stops above the fill and distinguishes the filled track', async () => {
  const style = document.createElement('style'); style.textContent = readFileSync('apps/harness-react/src/styles/composer.css', 'utf8'); document.head.append(style)
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value="medium" disabled={false} onChange={vi.fn()} />))
  const ticks = node.querySelector<HTMLElement>('.mira-thought-slider__ticks')!
  expect(ticks.children).toHaveLength(4)
  expect(Number(getComputedStyle(ticks).zIndex)).toBeGreaterThan(Number(getComputedStyle(node.querySelector<HTMLElement>('.mira-thought-slider__fill')!).zIndex) || 0)
  expect(ticks.querySelectorAll('[data-filled]')).toHaveLength(3)
  expect(Number(getComputedStyle(node.querySelector<HTMLElement>('.mira-thought-slider__thumb')!).zIndex)).toBeGreaterThanOrEqual(Number(getComputedStyle(ticks).zIndex))
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value="high" disabled={false} onChange={vi.fn()} />))
  expect(node.querySelector('.mira-thought-slider__ticks')).toBeNull()
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value="low" disabled={false} onChange={vi.fn()} />))
  expect(node.querySelectorAll('.mira-thought-slider__ticks i')).toHaveLength(4)
  style.remove()
})

it('renders only the stops supported by the selected model', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const choices = modelReasoningOptions({ reasoning: true, efforts: ['low', 'high', 'max'] })
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={choices} value="high" disabled={false} onChange={vi.fn()} />))
  expect(node.querySelectorAll('.mira-thought-slider__ticks i')).toHaveLength(3)
  expect(node.querySelector<HTMLElement>('.mira-thought-slider')!.style.getPropertyValue('--mira-thought-position')).toBe('0.5')
  expect(node.querySelector('[data-max]')).toBeNull()
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={choices} value="max" disabled={false} onChange={vi.fn()} />))
  expect(node.querySelector('[data-max]')).not.toBeNull()
  expect(node.querySelector('.mira-thought-slider__ticks')).toBeNull()
  expect(node.querySelectorAll('.mira-thought-slider__particles i')).toHaveLength(9)
  expect(node.querySelector('input')!.getAttribute('aria-valuetext')).toBe('最大')
})

it('supports seven model-specific efforts including none, xhigh and ultra', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const onChange = vi.fn()
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={sevenChoices} value="xhigh" disabled={false} onChange={onChange} />))
  expect(node.querySelectorAll('.mira-thought-slider__ticks i')).toHaveLength(7)
  expect(node.querySelector<HTMLElement>('.mira-thought-slider')!.style.getPropertyValue('--mira-thought-position')).toBe(String(4 / 6))
  expect(node.querySelector('input')!.getAttribute('aria-valuetext')).toBe('极高')
  const input = node.querySelector<HTMLInputElement>('input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '6')
  await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })))
  expect(onChange).toHaveBeenCalledWith('ultra')
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={sevenChoices} value="none" disabled={false} onChange={onChange} />))
  expect(node.querySelector('input')!.getAttribute('aria-valuetext')).toBe('关闭')
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={sevenChoices} value="ultra" disabled={false} onChange={onChange} />))
  expect(node.querySelector('[data-max]')).not.toBeNull()
  expect(node.querySelectorAll('.mira-thought-slider__particles i')).toHaveLength(9)
})

it('does not render a range for a single supported effort', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const choices = modelReasoningOptions({ reasoning: true, efforts: ['high'] })
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={choices} value="high" disabled={false} onChange={vi.fn()} />))
  expect(node.querySelector('.mira-thought-slider')).toBeNull()
  expect(node.querySelector('input')).toBeNull()
})

it('shows track sparkles only at the highest reasoning level', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const render = async (value: string) => { await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value={value} disabled={false} onChange={vi.fn()} />)) }
  for (const level of ['off', 'low', 'medium']) { await render(level); expect(node.querySelector('.mira-thought-slider__particles')).toBeNull() }
  await render('high'); expect(node.querySelectorAll('.mira-thought-slider__particles i')).toHaveLength(9)
  await render('medium'); expect(node.querySelector('.mira-thought-slider__particles')).toBeNull()
})

it('accepts a keyboard-style range change through the existing reasoning callback', async () => {
  const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
  const onChange = vi.fn()
  await act(async () => renderer!.render(<ComposerThoughtSlider choices={legacyChoices} value="low" disabled={false} onChange={onChange} />))
  const input = node.querySelector<HTMLInputElement>('input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2')
  await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })))
  expect(onChange).toHaveBeenCalledWith('medium')
})

describe('combined model panel', () => {
  it('shows a single supported effort as fixed text without a slider or shortcut', async () => {
    const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
    const model = { providerId: 'a', providerName: '供应商 A', modelId: 'one', reasoning: true, efforts: ['high'] }
    await act(async () => renderer!.render(<Popover.Root open><Popover.Trigger>选择模型</Popover.Trigger><MiraCombinedModelMenu open models={[model]} selected={model} reasoningLevel="medium" disabled={false} shortcut="⌘T" onSelect={vi.fn()} onReasoning={vi.fn()} onManage={vi.fn()} onRequestClose={vi.fn()} onReturnFocus={vi.fn()} onEscapeKeyDown={vi.fn()} /></Popover.Root>))
    const label = document.querySelector('.mira-combined-model__effort strong')
    expect(label?.textContent).toBe('高')
    expect(label?.getAttribute('data-fixed')).toBe('true')
    expect(document.querySelector('.mira-combined-model__effort')).not.toBeNull()
    expect(document.querySelector('.mira-thought-slider')).toBeNull()
    expect(document.querySelector('.mira-combined-model__effort kbd')).toBeNull()
  })

  it('rolls the visible effort label when the reasoning level changes', async () => {
    const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
    const model = { providerId: 'a', providerName: '供应商 A', modelId: 'one', reasoning: true }
    function View({ level }: { level: string }) {
      return <Popover.Root open><Popover.Trigger>选择模型</Popover.Trigger><MiraCombinedModelMenu open models={[model]} selected={model} reasoningLevel={level} disabled={false} shortcut="⌘T" onSelect={vi.fn()} onReasoning={vi.fn()} onManage={vi.fn()} onRequestClose={vi.fn()} onReturnFocus={vi.fn()} onEscapeKeyDown={vi.fn()} /></Popover.Root>
    }
    await act(async () => renderer!.render(<View level="low" />))
    await act(async () => renderer!.render(<View level="high" />))
    const label = document.querySelector('.mira-combined-model__effort strong')!
    expect(label.querySelector('.mira-permission-roll__previous')?.textContent).toBe('低')
    expect(label.querySelector('.mira-permission-roll__current')?.textContent).toBe('高')
    expect(label.querySelector('[data-rolling]')).not.toBeNull()
    expect(label.hasAttribute('data-max')).toBe(true)
  })

  it('places management in the provider popup and marks the model with a dot', async () => {
    const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
    const models = [{ providerId: 'a', providerName: '供应商 A', modelId: 'one', reasoning: true, multimodal: true }, { providerId: 'b', providerName: '供应商 B', modelId: 'two', reasoning: true }]
    const onSelect = vi.fn(), onManage = vi.fn()
    function View() {
      const [selected, setSelected] = useState(models[0])
      return <Popover.Root open><Popover.Trigger>选择模型</Popover.Trigger><MiraCombinedModelMenu open models={models} selected={selected} reasoningLevel="medium" disabled={false} shortcut="⌘T" onSelect={model => { onSelect(model); setSelected(model) }} onReasoning={vi.fn()} onManage={onManage} onRequestClose={vi.fn()} onReturnFocus={vi.fn()} onEscapeKeyDown={vi.fn()} /></Popover.Root>
    }
    await act(async () => renderer!.render(<View />))
    const panel = document.querySelector<HTMLElement>('[aria-label="选择模型与思考强度"]')!
    expect(panel.textContent).not.toContain('视觉')
    expect(panel.textContent).not.toContain('管理模型')
    expect(panel.querySelector('[role="option"][aria-selected="true"] .mira-model-menu__dot')).not.toBeNull()
    const trigger = panel.querySelector<HTMLButtonElement>('[aria-label="选择模型供应商"]')!
    await act(async () => { trigger.click() })
    let popup = document.querySelector<HTMLElement>('[aria-label="模型供应商"][data-state]')!
    expect(popup.textContent).toContain('管理模型')
    const second = Array.from(popup.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(item => item.textContent?.includes('供应商 B'))!
    await act(async () => second.click())
    expect(onSelect).toHaveBeenCalledWith(models[1])
    expect(panel.textContent).toContain('two')
    await act(async () => trigger.click())
    popup = document.querySelector<HTMLElement>('[aria-label="模型供应商"][data-state]')!
    const manage = Array.from(popup.querySelectorAll('button')).find(item => item.textContent === '管理模型')!
    await act(async () => manage.click())
    expect(onManage).toHaveBeenCalledOnce()
  })

  it('closes the panel after choosing a model but stays open while browsing providers', async () => {
    const node = document.createElement('div'); document.body.append(node); renderer = createRoot(node)
    const models = [{ providerId: 'a', providerName: '供应商 A', modelId: 'one', reasoning: true }, { providerId: 'b', providerName: '供应商 B', modelId: 'two', reasoning: true }]
    const onSelect = vi.fn(), onRequestClose = vi.fn()
    function View() {
      const [selected, setSelected] = useState(models[0])
      return <Popover.Root open><Popover.Trigger>选择模型</Popover.Trigger><MiraCombinedModelMenu open models={models} selected={selected} reasoningLevel="medium" disabled={false} shortcut="⌘T" onSelect={model => { onSelect(model); setSelected(model) }} onReasoning={vi.fn()} onManage={vi.fn()} onRequestClose={onRequestClose} onReturnFocus={vi.fn()} onEscapeKeyDown={vi.fn()} /></Popover.Root>
    }
    await act(async () => renderer!.render(<View />))
    const panel = document.querySelector<HTMLElement>('[aria-label="选择模型与思考强度"]')!
    await act(async () => panel.querySelector<HTMLButtonElement>('[aria-label="选择模型供应商"]')!.click())
    const popup = document.querySelector<HTMLElement>('[aria-label="模型供应商"][data-state]')!
    const provider = Array.from(popup.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(item => item.textContent?.includes('供应商 B'))!
    await act(async () => provider.click())
    expect(onSelect).toHaveBeenCalledWith(models[1])
    expect(onRequestClose).not.toHaveBeenCalled()
    expect(panel.isConnected).toBe(true)
    await act(async () => panel.querySelector<HTMLButtonElement>('.mira-combined-model__option')!.click())
    expect(onRequestClose).toHaveBeenCalledOnce()
  })
})
