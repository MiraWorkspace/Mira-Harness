import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { miraToolRelativePath } from '../../lib/mira-workspace-path'

export { miraToolRelativePath }

export class MiraConversationDetailMemory {
  private sessions = new Map<string, Set<string>>()

  isOpen(scope: string, key: string) { return this.sessions.get(scope)?.has(key) ?? false }

  setOpen(scope: string, key: string, open: boolean) {
    const entries = this.sessions.get(scope) ?? new Set<string>()
    if (open) entries.add(key)
    else entries.delete(key)
    this.sessions.delete(scope)
    if (entries.size) this.sessions.set(scope, entries)
    // Match the conversation scroll memory's recent-session bound.
    while (this.sessions.size > 200) this.sessions.delete(this.sessions.keys().next().value!)
  }
}

const DetailContext = createContext<{ memory: MiraConversationDetailMemory; scope: string; directory?: string } | null>(null)

export function MiraConversationDetails({ memory, scope, directory, children }: { memory: MiraConversationDetailMemory; scope: string; directory?: string; children: ReactNode }) {
  const value = useMemo(() => ({ memory, scope, directory }), [memory, scope, directory])
  return <DetailContext.Provider value={value}>{children}</DetailContext.Provider>
}

export function useMiraToolFilePath(target: string | undefined) {
  return miraToolRelativePath(target, useContext(DetailContext)?.directory)
}

export function useMiraConversationDetail(key: string) {
  const context = useContext(DetailContext)
  const identity = JSON.stringify([context?.scope, key])
  const saved = () => context?.memory.isOpen(context.scope, key) ?? false
  const [state, setState] = useState(() => ({ identity, open: saved() }))
  const open = state.identity === identity ? state.open : saved()
  return [open, (next: boolean) => {
    context?.memory.setOpen(context.scope, key, next)
    setState(previous => previous.identity === identity && previous.open === next ? previous : { identity, open: next })
  }] as const
}
