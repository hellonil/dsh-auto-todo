import type { TaskRun } from './board-model.ts'

export interface ExecutionWorkspace { workspaceId: string; title: string; path: string }
export type ExecutionStatus = 'queued' | 'running' | 'waiting' | 'finished' | 'unavailable' | 'submitted'
export interface ExecutionInput { taskId: string; date: string; workspaceId: string; text: string; requestId: string }
export type ExecutionReceipt = Pick<ExecutionInput, 'taskId' | 'date' | 'requestId'> & { status: 'submitted' | 'failed' | 'uncertain' }

type ChatSubmission = { abandon(): void; send(): Promise<void> }

export async function submitTaskInChat(input: ExecutionInput, deps: {
  prepare(input: ExecutionInput): Promise<{ run: TaskRun; proceed: boolean }>
  begin(sessionId: string, text: string): Promise<ChatSubmission>
  finish(receipt: ExecutionReceipt): Promise<TaskRun>
}): Promise<TaskRun> {
  const { run, proceed } = await deps.prepare(input)
  if (!proceed || !run.sessionId) return run
  const { taskId, date, requestId } = input
  let submission: ChatSubmission | undefined
  let status: ExecutionReceipt['status'] = 'failed'
  try {
    submission = await deps.begin(run.sessionId, input.text)
    await submission.send()
    status = 'submitted'
  } catch (error) {
    submission?.abandon()
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
    if (submission && code !== 'gateway/bad-request' && code !== 'session/model-unavailable'
      && code !== 'session/writer-held' && code !== 'session/agent-busy') status = 'uncertain'
  }
  return deps.finish({ taskId, date, requestId, status })
}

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
  statusSource?: Source<ReadonlyMap<string, { running: boolean | undefined; pendingInteraction: unknown }>>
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
    const source = deps.statusSource
    const fromSource = () => {
      const state = source?.getSnapshot().get(sessionId)
      if (state?.pendingInteraction) return 'waiting'
      if (state?.running === true) return 'running'
      if (state?.running === false) return 'finished'
    }
    let remoteStatus: ExecutionStatus | undefined
    const sync = () => {
      const status = fromSource()
      publish(status === 'finished' && remoteStatus === 'queued' ? 'queued' : status ?? remoteStatus ?? 'unavailable')
    }
    const unsubscribe = source?.subscribe(sync)
    if (unsubscribe) signal.addEventListener('abort', unsubscribe, { once: true })
    const initial = fromSource()
    if (initial) publish(initial)
    try {
      const updates = deps.observe(sessionId, signal)
      if (updates) for await (const state of updates) {
        remoteStatus = executionStatus(state)
        sync()
      }
    } catch {
      remoteStatus = undefined
    }
    while (!signal.aborted) {
      try {
        remoteStatus = executionStatus(await deps.readState(sessionId, signal))
      } catch {
        remoteStatus = undefined
      }
      sync()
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
