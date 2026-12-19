import { afterEach, describe, expect, it, vi } from 'vitest'
import { Agent } from '@earendil-works/pi-agent-core'
import { HarnessRuntime } from '../electron/services/harnessRuntime'
import { HarnessMemoryCoordinator } from '../electron/services/harnessMemoryCoordinator'
import type { ProviderModelConfig } from '../src/config/harness'

afterEach(() => vi.restoreAllMocks())

function setup(models: ProviderModelConfig[]) {
  let session: any = {
    id: 's', title: 'Efforts', titleSource: 'manual', permissionMode: 'default',
    pendingInteraction: { kind: 'plan-review', status: 'waiting' },
    messages: [{ id: 'u', role: 'user', content: '分析项目', createdAt: 1 }],
    toolCalls: [], createdAt: 1, updatedAt: 1,
  }
  const provider = { id: 'p', providerKey: 'custom', name: 'Test', endpoint: 'http://localhost:1', enabled: true, authMode: 'none', models }
  const database: any = {
    hooks: { list: () => [], assert: () => {} },
    plugins: { snapshots: () => [], reminder: () => '', catalog: () => [] },
    skills: { resolve: () => [], resolvePrompt: () => [] },
    memories: { enabled: () => false },
    getSnapshot: () => ({ preferences: {} }),
    instructions: { resolve: () => [] },
    models: { get: () => provider, getSecret: () => '' },
    harness: {
      getPermissionConfig: () => ({ globalDefaultMode: 'default' }),
      updateSession: vi.fn((value: any) => { session = structuredClone(value); return structuredClone(session) }),
      getSession: () => structuredClone(session),
      setActiveRun: vi.fn(), setStatus: vi.fn(),
      appendAssistantDelta: vi.fn(),
      finalizeAssistantMessage: vi.fn(() => structuredClone(session)),
      pendingFileRewinds: () => [],
    },
  }
  const runtime = new HarnessRuntime(database, { getTools: () => [] } as any)
  const compact = vi.spyOn(runtime as any, 'compactContext').mockImplementation(async (_sender: any, value: any) => value)
  vi.spyOn(runtime as any, 'tools').mockReturnValue({ tools: [], descriptors: new Map(), cancelPending: vi.fn() })
  vi.spyOn(runtime as any, 'environmentContext').mockReturnValue({})
  vi.spyOn(runtime as any, 'publishContextUsage').mockImplementation((_sender: any, value: any) => value)
  const memory = vi.spyOn((runtime as any).memoryCoordinator, 'scheduleAutoSave').mockImplementation(() => {})
  vi.spyOn(Agent.prototype, 'subscribe').mockReturnValue(() => {})
  const promptStates: Array<{ thinkingLevel: string; model: any }> = []
  vi.spyOn(Agent.prototype, 'prompt').mockImplementation(async function (this: Agent) {
    promptStates.push({ thinkingLevel: this.state.thinkingLevel, model: this.state.model })
    this.state.messages.push({
      role: 'assistant', content: [{ type: 'text', text: '完成' }], api: 'openai-completions', provider: 'mira-openai', model: 'model', stopReason: 'stop', timestamp: 2,
      usage: { input: 2, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 3, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    } as any)
  })
  const sender = { isDestroyed: () => false, send: vi.fn() }
  return { runtime, database, sender, compact, memory, promptStates, session: () => session }
}

describe('runtime model effort boundaries', () => {
  it('stores raw efforts while using pi slots for the main run, compaction and memory', async () => {
    const efforts = ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    const view = setup([{ id: 'model', enabled: true, reasoning: true, efforts, contextWindow: 8192 }])
    await (view.runtime as any).runAgent(view.sender, 's', view.session(), {
      providerId: 'p', modelId: 'model', thinkingLevel: 'ultra',
    }, { id: 'p', name: 'Test', endpoint: 'http://localhost:1', models: [{ id: 'model', enabled: true, reasoning: true, efforts }] }, 'unused')

    expect(view.session().modelThinkingLevel).toBe('ultra')
    expect(view.promptStates[0]).toMatchObject({ thinkingLevel: 'max', model: { thinkingLevelMap: { max: 'ultra' } } })
    expect(view.compact.mock.calls[0][5]).toBe('max')
    expect(view.memory.mock.calls[0][4]).toBe('max')
  })

  it('uses the model default when a single-effort model receives no explicit level', async () => {
    const efforts = ['high']
    const view = setup([{ id: 'model', enabled: true, reasoning: true, efforts, contextWindow: 8192 }])
    await (view.runtime as any).runAgent(view.sender, 's', view.session(), {
      providerId: 'p', modelId: 'model',
    }, { id: 'p', name: 'Test', endpoint: 'http://localhost:1', models: [{ id: 'model', enabled: true, reasoning: true, efforts }] }, 'unused')

    expect(view.session().modelThinkingLevel).toBe('high')
    expect(view.promptStates[0]).toMatchObject({ thinkingLevel: 'minimal', model: { thinkingLevelMap: { minimal: 'high' } } })
    expect(view.compact.mock.calls[0][5]).toBe('minimal')
    expect(view.memory.mock.calls[0][4]).toBe('minimal')
  })

  it('rejects explicit levels outside the selected model while preserving legacy and off handling', () => {
    const dynamic = setup([{ id: 'model', enabled: true, reasoning: true, efforts: ['high'], contextWindow: 8192 }])
    expect(() => dynamic.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'medium' })).toThrow('不支持该推理档位')
    expect(() => dynamic.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'high' })).not.toThrow()

    const legacy = setup([{ id: 'model', enabled: true, reasoning: true, contextWindow: 8192 }])
    expect(() => legacy.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'high' })).not.toThrow()
    expect(() => legacy.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'ultra' })).toThrow('不支持该推理档位')

    const plain = setup([{ id: 'model', enabled: true, reasoning: false, contextWindow: 8192 }])
    expect(() => plain.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'off' })).not.toThrow()
    expect(() => plain.runtime.assertMessageSelection({ providerId: 'p', modelId: 'model', thinkingLevel: 'high' })).toThrow('不支持该推理档位')
  })

  it('maps an explicit project-memory request from the raw effort to its pi slot', async () => {
    const model: ProviderModelConfig = { id: 'model', enabled: true, reasoning: true, efforts: ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'], contextWindow: 8192 }
    const provider = { id: 'p', providerKey: 'custom' as const, name: 'Test', endpoint: 'http://localhost:1', enabled: true, authMode: 'none' as const, models: [model], hasApiKey: false, createdAt: 1, updatedAt: 1 }
    const database: any = {
      memories: { enabled: () => true },
      harness: { getSession: () => ({ projectId: 'project', messages: [{ role: 'user' }, { role: 'assistant' }] }) },
      modelTrace: { write: vi.fn() },
    }
    const coordinator = new HarnessMemoryCoordinator(database, vi.fn(), vi.fn())
    const save = vi.spyOn(coordinator as any, 'saveLongTerm').mockResolvedValue(undefined)
    await coordinator.saveProject({} as any, 'session', { providerId: 'p', modelId: 'model', thinkingLevel: 'ultra' }, {
      isRunning: () => false, requireProvider: () => ({ provider, apiKey: '' }), toAgentMessage: () => undefined,
    })
    expect(save.mock.calls[0][4]).toBe('max')
  })

  it('passes pi slots to delegated tasks and maps each child override from its raw effort', async () => {
    const efforts = ['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']
    const view = setup([{ id: 'model', enabled: true, reasoning: true, efforts, contextWindow: 8192 }])
    const session = view.session()
    session.workingDirectory = '/tmp/project'
    view.database.harness.updateSession(session)
    let created: any
    vi.spyOn((view.runtime as any).subtaskCoordinator, 'create').mockImplementation((options: any) => {
      created = options
      return { tools: [], runtime: { list: () => [], active: () => [], close: async () => {} } }
    })
    await (view.runtime as any).runAgent(view.sender, 's', view.session(), {
      providerId: 'p', modelId: 'model', thinkingLevel: 'ultra',
    }, { id: 'p', name: 'Test', endpoint: 'http://localhost:1', models: [{ id: 'model', enabled: true, reasoning: true, efforts }] }, 'unused')

    expect(created.thinkingLevel).toBe('max')
    expect(created.resolveModel({ providerId: 'p', modelId: 'model', thinkingLevel: 'ultra' }).thinkingLevel).toBe('max')
    expect(created.resolveModel({ providerId: 'p', modelId: 'model', thinkingLevel: 'xhigh' }).thinkingLevel).toBe('high')
  })
})
