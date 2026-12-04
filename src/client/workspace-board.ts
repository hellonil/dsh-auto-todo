/** Workspace board transport and one shared, revisioned client view. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { boardActions } from '../board-actions.ts'
import { emptyBoard, isBoard, boardDate, type Board, type TaskPatch } from './board-model.ts'
import { isCreateAction, type BoardActions, type BoardStore } from './board-store.ts'

export interface BoardRemote {
  boardSnapshot(revision: number): Promise<string>
  boardImport(snapshot: string): Promise<string>
  boardApply(operation: string): Promise<string>
}

type BoardPayload = {
  revision: number
  board?: Board
  result?: unknown
  migrationConflict?: true
}

type LoadState = 'loading' | 'needsImport' | 'ready' | 'loadFailed'
type SyncState = {
  load: LoadState
  hasBoard: boolean
  saveFailed: boolean
  migrationFailed: boolean
  migrationConflict: boolean
}

type ActionName = keyof BoardActions
type PendingWrite = {
  name: ActionName
  json: string
  project?: (board: Board) => void
  resolve: (result: unknown) => void
  reject: (error: unknown) => void
}

const FAST_POLL = 1_000
const MAX_POLL = 10_000
const HIDDEN_POLL = 30_000
const PROJECTED_ACTIONS = new Set<ActionName>(['setViewedDate', 'setListHeight', 'setCompleted', 'updateTask'])

function decode(json: string): BoardPayload | null {
  const payload = JSON.parse(json) as BoardPayload | null
  if (payload === null) return null
  if (!Number.isSafeInteger(payload.revision) || payload.revision < 0 ||
      (payload.board !== undefined && !isBoard(payload.board))) {
    throw new Error('Invalid auto-todo workspace snapshot')
  }
  return payload
}

function fullPayload(json: string): BoardPayload & { board: Board } {
  const payload = decode(json)
  if (payload?.board === undefined) throw new Error('Missing auto-todo workspace board')
  return { ...payload, board: payload.board }
}

/** The main panel and sidebar subscribe to the same workspace board. */
export function createWorkspaceBoard(remote: BoardRemote, importSource: (includeSeed: boolean) => string | null) {
  let authoritative = emptyBoard(boardDate(Date.now()))
  const board = createSnapshotStore(authoritative)
  const projection = createSnapshotStore(authoritative)
  const status = createSnapshotStore<SyncState>({
    load: 'loading', hasBoard: false, saveFailed: false, migrationFailed: false, migrationConflict: false,
  })
  let revision = -1
  let viewers = 0
  let mainViews = 0
  let migrationChecked = false
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let pollDelay = FAST_POLL
  let reading: Promise<boolean> | undefined
  let currentWrite: PendingWrite | undefined
  let saveFailures = 0
  const writes: PendingWrite[] = []

  function publish(): void {
    projection.set(authoritative)
    const current = currentWrite
    projection.update(draft => {
      current?.project?.(draft)
      for (const write of writes) write.project?.(draft)
    })
    board.set(projection.getSnapshot())
  }

  function accept(nextRevision: number, nextBoard: Board): boolean {
    if (nextRevision <= revision) return false
    revision = nextRevision
    authoritative = nextBoard
    return true
  }

  function markReady(): void {
    status.update(draft => { draft.hasBoard = true; draft.load = 'ready' })
  }

  async function checkMigration(missing: boolean, initialize: boolean): Promise<boolean> {
    if ((!initialize && mainViews === 0) || migrationChecked) return false
    try {
      const source = importSource(missing)
      const payload = source === null ? null : fullPayload(await remote.boardImport(source))
      if (disposed) return false
      migrationChecked = true
      const changed = payload !== null && accept(payload.revision, payload.board)
      if (changed) publish()
      status.update(draft => {
        draft.migrationFailed = false
        draft.migrationConflict = payload?.migrationConflict === true
      })
      return changed
    } catch {
      if (!disposed) status.update(draft => { draft.migrationFailed = true })
      return false
    }
  }

  function clearTimer(): void {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
  }

  function schedule(): void {
    clearTimer()
    if (disposed || viewers === 0) return
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    timer = setTimeout(() => { void refresh() }, hidden ? HIDDEN_POLL : pollDelay)
  }

  function refresh(initialize = false): Promise<boolean> {
    if (disposed) return Promise.resolve(false)
    if (reading !== undefined) return reading
    clearTimer()
    const requested = revision
    reading = (async () => {
      try {
        const snapshot = decode(await remote.boardSnapshot(requested))
        if (disposed) return false
        let changed = false
        if (snapshot === null) {
          if (revision >= 0 && requested !== revision) return true
          if (revision >= 0) throw new Error('Workspace board is missing')
        } else if (snapshot.board !== undefined) {
          changed = accept(snapshot.revision, snapshot.board)
          if (changed) publish()
        } else if (requested < 0 || snapshot.revision !== requested) {
          throw new Error('Workspace snapshot has no board for the requested revision')
        }
        if (revision >= 0) markReady()
        const migrated = await checkMigration(snapshot === null, initialize)
        if (disposed) return false
        if (revision >= 0) markReady()
        else status.update(draft => { draft.load = 'needsImport' })
        pollDelay = changed || migrated ? FAST_POLL : Math.min(MAX_POLL, pollDelay * 2)
        return revision >= 0 || !status.getSnapshot().migrationFailed
      } catch {
        if (disposed) return false
        if (requested === revision) status.update(draft => { draft.load = 'loadFailed' })
        pollDelay = Math.min(MAX_POLL, pollDelay * 2)
        return false
      }
    })().finally(() => {
      reading = undefined
      schedule()
    })
    return reading
  }

  async function flush(): Promise<void> {
    if (currentWrite !== undefined) return
    while (!disposed) {
      const write = writes.shift()
      if (write === undefined) return
      currentWrite = write
      try {
        const payload = fullPayload(await remote.boardApply(write.json))
        if (disposed) {
          write.reject(new Error('Auto-todo workspace client was disposed'))
          return
        }
        if (isCreateAction(write.name) && payload.result !== null && typeof payload.result !== 'string') {
          throw new Error('Missing auto-todo task ID')
        }
        accept(payload.revision, payload.board)
        write.resolve(payload.result)
      } catch (error) {
        if (!disposed) {
          saveFailures += 1
          status.update(draft => { draft.saveFailed = true })
        }
        write.reject(error)
      } finally {
        currentWrite = undefined
        if (!disposed) publish()
      }
    }
  }

  function send(name: ActionName, args: unknown[]): Promise<unknown> {
    if (disposed || revision < 0) return Promise.resolve(isCreateAction(name) ? null : undefined)
    const json = JSON.stringify({ name, args })
    const result = new Promise<unknown>((resolve, reject) => {
      const write: PendingWrite = { name, json, resolve, reject }
      const appendsProgress = name === 'updateTask' && (args[1] as TaskPatch).progressEntry !== undefined
      if (PROJECTED_ACTIONS.has(name) && !appendsProgress) {
        const project = boardActions[name] as (draft: Board, ...params: unknown[]) => void
        write.project = draft => { project(draft, ...args) }
      }
      const previous = writes.at(-1)
      // Resize updates specify absolute heights. Coalesce consecutive unsent moves.
      if (name === 'setListHeight' && previous?.name === name) {
        writes.pop()
        previous.resolve(undefined)
      }
      writes.push(write)
      if (write.project !== undefined) publish()
    })
    // Most UI handlers are fire-and-forget. The save error is also observable.
    void result.catch(() => {})
    void flush()
    return result
  }

  const actions = Object.fromEntries(Object.keys(boardActions).map(key => [
    key, (...args: unknown[]) => send(key as ActionName, args),
  ])) as BoardActions
  const store: BoardStore = { getSnapshot: board.getSnapshot, subscribe: board.subscribe, actions }

  const wake = () => {
    if (viewers > 0 && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
      pollDelay = FAST_POLL
      void refresh()
    }
  }

  function attach(main: boolean): () => void {
    if (disposed) return () => {}
    viewers += 1
    if (main) mainViews += 1
    if (viewers === 1) {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake)
      wake()
      if (reading === undefined) void refresh()
    } else if (main && !migrationChecked) {
      void refresh()
    }
    return () => {
      if (main) mainViews -= 1
      viewers -= 1
      if (viewers === 0) {
        clearTimer()
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake)
      }
    }
  }

  return {
    store,
    status,
    attach,
    async ensureReady(): Promise<void> {
      if (revision < 0 && reading !== undefined) await reading
      if (revision < 0) await refresh(true)
      if (disposed || revision < 0) throw new Error('Auto-todo workspace board is unavailable')
    },
    async retry(): Promise<void> {
      const failures = saveFailures
      pollDelay = FAST_POLL
      if (await refresh() && !disposed && failures === saveFailures) {
        status.update(draft => { draft.saveFailed = false })
      }
    },
    dispose(): void {
      disposed = true
      clearTimer()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake)
      const error = new Error('Auto-todo workspace client was disposed')
      currentWrite?.reject(error)
      for (const write of writes.splice(0)) write.reject(error)
    },
  }
}

export type WorkspaceBoard = ReturnType<typeof createWorkspaceBoard>
