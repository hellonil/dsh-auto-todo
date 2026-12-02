import type { TaskRun } from './board-model.ts'

export interface ExecutionWorkspace { workspaceId: string; title: string; path: string }
export type ExecutionStatus = 'queued' | 'running' | 'waiting' | 'finished' | 'unavailable' | 'submitted'
export interface ExecutionInput { taskId: string; date: string; workspaceId: string; text: string; requestId: string }

export function newExecutionRequestId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

interface Source<Value> {
  getSnapshot(): Value
  subscribe(listener: () => void): () => void
}

export interface ExecutionActions {
  list: Source<readonly ExecutionWorkspace[] | null | undefined>
  start(input: ExecutionInput): Promise<TaskRun>
  watch(sessionId: string, listener: (status: ExecutionStatus) => void): () => void
  open(sessionId: string): void
}

type WorkspaceSnapshot = { items: readonly ExecutionWorkspace[]; state: string; phase?: string }
type SessionState = { running: boolean; queue: readonly unknown[] | null; pendingInput: readonly unknown[] }

export function executionStatus(state: SessionState): ExecutionStatus {
  if (state.pendingInput.length > 0) return 'waiting'
  if (state.running) return 'running'
  if (state.queue?.length) return 'queued'
  return 'finished'
}

interface ExecutionDependencies {
  workspaceList: Source<WorkspaceSnapshot> | undefined
  start(input: ExecutionInput): Promise<TaskRun>
  observe(sessionId: string, signal: AbortSignal): AsyncIterable<SessionState> | undefined
  readState(sessionId: string, signal: AbortSignal): Promise<SessionState>
  open(sessionId: string): void
}

export function createExecutionActions(deps: ExecutionDependencies): ExecutionActions & { dispose(): void } {
  type Watch = { abort: AbortController; listeners: Set<(status: ExecutionStatus) => void>; status: ExecutionStatus }
  const watches = new Map<string, Watch>()
  const list = deps.workspaceList
  let disposed = false

  async function stream(sessionId: string, watch: Watch) {
    const { signal } = watch.abort
    function publish(status: ExecutionStatus) {
      if (signal.aborted || status === watch.status) return
      watch.status = status
      for (const listener of watch.listeners) listener(status)
    }
    try {
      const updates = deps.observe(sessionId, signal)
      if (updates) for await (const state of updates) publish(executionStatus(state))
    } catch {
      publish('unavailable')
    }
    while (!signal.aborted) {
      try {
        publish(executionStatus(await deps.readState(sessionId, signal)))
      } catch {
        publish('unavailable')
      }
      if (signal.aborted) break
      await new Promise<void>(resolve => {
        const timer = setTimeout(finish, watch.status === 'finished' || watch.status === 'unavailable' ? 12_000 : 2_000)
        function finish() {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        signal.addEventListener('abort', finish, { once: true })
      })
    }
  }

  return {
    list: {
      getSnapshot() {
        const snapshot = list?.getSnapshot()
        if (!snapshot || snapshot.state === 'error') return null
        if (snapshot.state === 'loading' || snapshot.phase === 'pending') return undefined
        return snapshot.items
      },
      subscribe(listener) { return list?.subscribe(listener) ?? (() => {}) },
    },
    start: deps.start,
    open: deps.open,
    watch(sessionId, listener) {
      if (disposed) { listener('unavailable'); return () => {} }
      let current = watches.get(sessionId)
      if (!current) {
        current = { abort: new AbortController(), listeners: new Set(), status: 'submitted' }
        watches.set(sessionId, current)
        void stream(sessionId, current)
      }
      const watch = current
      watch.listeners.add(listener)
      listener(watch.status)
      return () => {
        watch.listeners.delete(listener)
        if (!watch.listeners.size && watches.get(sessionId) === watch) {
          watches.delete(sessionId)
          watch.abort.abort()
        }
      }
    },
    dispose() {
      disposed = true
      for (const watch of watches.values()) watch.abort.abort()
      watches.clear()
    },
  }
}
