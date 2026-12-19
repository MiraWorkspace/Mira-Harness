import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { ModelReasoningOption } from '../../lib/model-reasoning'

const particles = [
  [9, 31, 2.6, 0], [18, 69, 3.2, -1.3], [29, 25, 3.8, -0.8], [38, 60, 2.8, -2],
  [49, 36, 3.5, -1.6], [59, 71, 2.9, -0.4], [70, 27, 3.6, -2.4], [79, 62, 3.1, -1.1], [91, 38, 4, -1.8],
]

const burstDots = [[-31, -6], [-27, -23], [-16, -34], [0, -39], [18, -34], [30, -23], [39, -8], [40, 9], [31, 24], [17, 36], [0, 40], [-17, 34], [-28, 23], [-36, 9]]

export function ComposerThoughtSlider({ choices, value, disabled, onChange }: { choices: readonly ModelReasoningOption[]; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const index = Math.max(0, choices.findIndex(choice => choice.value === value))
  const [dragPosition, setDragPosition] = useState<number | null>(null)
  const [burst, setBurst] = useState(0)
  const drag = useRef<{ pointerId: number; index: number; position: number; width: number } | null>(null)
  const burstPending = useRef(false)
  const burstTimer = useRef<number | undefined>(undefined)
  const currentIndex = useRef(index)
  currentIndex.current = index
  useEffect(() => () => window.clearTimeout(burstTimer.current), [])
  const maximum = Math.max(0, choices.length - 1)
  const position = dragPosition ?? (maximum ? index / maximum : 1)
  const visualIndex = drag.current?.index ?? index
  const move = (event: PointerEvent<HTMLInputElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width <= 34) return
    const next = Math.min(1, Math.max(0, (event.clientX - rect.left - 17) / (rect.width - 34)))
    drag.current.position = next
    setDragPosition(next)
    const nextIndex = Math.round(next * maximum)
    const choice = choices[nextIndex]
    if (choice && nextIndex !== drag.current.index) { drag.current.index = nextIndex; onChange(choice.value) }
  }
  const fireBurst = () => {
    burstPending.current = false
    window.clearTimeout(burstTimer.current)
    if (currentIndex.current === maximum && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setBurst(current => current + 1)
  }
  const finish = (event: PointerEvent<HTMLInputElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return
    const { index: target, position: released, width } = drag.current
    drag.current = null
    setDragPosition(null)
    if (event.type === 'pointerup' && target === maximum) {
      burstPending.current = true
      if ((1 - released) * (width - 34) <= 2) fireBurst()
      else burstTimer.current = window.setTimeout(fireBurst, 460)
    }
  }
  if (choices.length < 2) return null
  return <div className="mira-thought-slider" data-dragging={dragPosition !== null || undefined} data-max={visualIndex === maximum || undefined} style={{ '--mira-thought-position': position } as CSSProperties}>
    <div className="mira-thought-slider__track" aria-hidden="true">
      {visualIndex !== maximum && <div className="mira-thought-slider__ticks">{choices.map((choice, i) => <i key={choice.value} data-filled={visualIndex > 0 && i / maximum <= position || undefined} style={{ left: `calc(17px + (100% - 34px) * ${i / maximum})` }} />)}</div>}
      {visualIndex > 0 && <div className="mira-thought-slider__fill">{visualIndex === maximum && <div className="mira-thought-slider__particles">{particles.map(([x, y, duration, delay], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDuration: `${duration}s`, animationDelay: `${delay}s` }} />)}</div>}</div>}
    </div>
    <div className="mira-thought-slider__thumb" aria-hidden="true" onTransitionEnd={event => { if (event.propertyName === 'left' && burstPending.current) fireBurst() }} />
    {burst > 0 && <div key={burst} className="mira-thought-slider__burst" aria-hidden="true" data-testid="thought-burst">{burstDots.map(([x, y], i) => <i key={i} style={{ '--burst-x': `${x}px`, '--burst-y': `${y}px`, '--burst-delay': `${(i % 3) * 15}ms` } as CSSProperties} />)}</div>}
    <input type="range" aria-label="思考强度" aria-valuetext={choices[index].label} min={0} max={maximum} step={1} value={index} disabled={disabled} onChange={event => { const next = Number(event.target.value), choice = choices[next]; if (!choice) return; onChange(choice.value); if (next === maximum && index !== maximum && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) setBurst(current => current + 1) }} onPointerDown={event => {
      if (disabled || event.button !== 0) return
      event.preventDefault(); event.currentTarget.focus()
      burstPending.current = false; window.clearTimeout(burstTimer.current)
      drag.current = { pointerId: event.pointerId, index, position, width: event.currentTarget.getBoundingClientRect().width }
      event.currentTarget.setPointerCapture(event.pointerId)
      move(event)
    }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
  </div>
}
