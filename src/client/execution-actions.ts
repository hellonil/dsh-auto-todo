import type { TaskRun } from './board-model.ts'

export interface ExecutionWorkspace { workspaceId: string; title: string; path: string; sessionIds?: readonly string[] }
export type ExecutionStatus = 'queued' | 'running' | 'waiting' | 'finished' | 'succeeded' | 'failed' | 'unknown'
export interface ExecutionInput { taskId: string; date: string; workspaceId: string; sessionId?: string; text: string; requestId: string }
export interface ExecutionSession { title?: string; displayTitle?: string }
type SessionDirectory = { byId: Readonly<Record<string, ExecutionSession>> }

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
  sessions?: Source<SessionDirectory>
  start(input: ExecutionInput): Promise<TaskRun>
  watch(sessionId: string, listener: (status: ExecutionStatus) => void): () => void
  open(sessionId: string): void
}

type WorkspaceSnapshot = { items: readonly ExecutionWorkspace[]; archivedSessionIds?: readonly string[]; state: string; phase?: string }
type SessionState = { running: boolean; queued: boolean; waiting: boolean; outcome?: 'succeeded' | 'failed' }

export function executionStatus(state: SessionState | null): ExecutionStatus {
  if (!state) return 'unknown'
  if (state.waiting) return 'waiting'
  if (state.running) return 'running'
  if (state.queued) return 'queued'
  return state.outcome ?? 'finished'
}

interface ExecutionDependencies {
  workspaceList: Source<WorkspaceSnapshot> | undefined
  sessions?: Source<SessionDirectory>
  statusSource?: Source<ReadonlyMap<string, { running: boolean | undefined; pendingInteraction: unknown }>>
  start(input: ExecutionInput): Promise<TaskRun>
  readState(sessionId: string, signal: AbortSignal): Promise<SessionState | null>
  open(sessionId: string): void
}

export function createExecutionActions(deps: ExecutionDependencies): ExecutionActions & { dispose(): void } {
  type Watch = { abort: AbortController; listeners: Set<(status: ExecutionStatus) => void>; status: ExecutionStatus }
  const watches = new Map<string, Watch>()
  const list = deps.workspaceList
  let lastSnapshot: WorkspaceSnapshot | undefined
  let selectableWorkspaces: readonly ExecutionWorkspace[] = []
  let disposed = false

  async function stream(sessionId: string, watch: Watch) {
    const { signal } = watch.abort
    function publish(status: ExecutionStatus) {
      if (signal.aborted || status === watch.status) return
      watch.status = status
      for (const listener of watch.listeners) listener(status)
    }
    const source = deps.statusSource
    let remoteState: SessionState | null = null
    const sync = () => {
      const state = source?.getSnapshot().get(sessionId)
      if (state?.pendingInteraction || remoteState?.waiting) publish('waiting')
      else if (state?.running === true) publish('running')
      else if (state?.running === false && !remoteState?.queued) publish(remoteState?.outcome ?? 'finished')
      else publish(executionStatus(remoteState))
    }
    const unsubscribe = source?.subscribe(sync)
    if (unsubscribe) signal.addEventListener('abort', unsubscribe, { once: true })
    sync()
    while (!signal.aborted) {
      try {
        remoteState = await deps.readState(sessionId, signal)
      } catch {
        remoteState = null
      }
      sync()
      if (signal.aborted) break
      await new Promise<void>(resolve => {
        const timer = setTimeout(finish, watch.status === 'finished' ? 12_000 : 2_000)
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
        if (snapshot !== lastSnapshot) {
          const archived = new Set(snapshot.archivedSessionIds)
          selectableWorkspaces = archived.size ? snapshot.items.map(item => ({
            ...item, sessionIds: item.sessionIds?.filter(id => !archived.has(id)) ?? [],
          })) : snapshot.items
          lastSnapshot = snapshot
        }
        return selectableWorkspaces
      },
      subscribe(listener) { return list?.subscribe(listener) ?? (() => {}) },
    },
    ...(deps.sessions ? { sessions: deps.sessions } : {}),
    start: deps.start,
    open: deps.open,
    watch(sessionId, listener) {
      if (disposed) { listener('unknown'); return () => {} }
      let current = watches.get(sessionId)
      if (!current) {
        current = { abort: new AbortController(), listeners: new Set(), status: 'unknown' }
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
