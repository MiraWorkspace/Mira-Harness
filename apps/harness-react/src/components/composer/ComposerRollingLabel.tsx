import { useEffect, useState } from 'react'

export function ComposerRollingLabel({ value }: { value: string }) {
  const [display, setDisplay] = useState<{ value: string; previous?: string; revision: number }>({ value, revision: 0 })
  if (display.value !== value) setDisplay({ value, previous: display.value, revision: display.revision + 1 })
  useEffect(() => {
    if (!display.previous) return
    const timer = window.setTimeout(() => setDisplay(current => ({ ...current, previous: undefined })), 220)
    return () => window.clearTimeout(timer)
  }, [display.revision])
  return <span className="mira-permission-roll" data-rolling={display.previous ? '' : undefined}>
    {display.previous && <span key={`previous-${display.revision}`} className="mira-permission-roll__previous" aria-hidden="true">{display.previous}</span>}
    <span key={display.revision} className="mira-permission-roll__current">{value}</span>
  </span>
}
