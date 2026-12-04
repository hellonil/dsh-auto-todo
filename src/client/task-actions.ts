/** Shared task creation and classification for both task views. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { TaskClassification } from '../types.ts'
import { suggestedTaskPatch, taskClassificationFingerprint, taskEnrichmentContext } from '../board-actions.ts'
import { isBoard, type Column } from './board-model.ts'
import type { BoardStore } from './board-store.ts'
import type { ModelActions } from './model-actions.ts'

export type ActivityState = 'classifying' | 'classifyFailed' | 'classifyNoTags'
export type TaskActivity = Partial<Record<string, ActivityState>>

export function createTaskActions(
  store: BoardStore, model: Pick<ModelActions, 'classify' | 'enrich'>, ensureReady?: () => Promise<void>,
) {
  const activity = createSnapshotStore<TaskActivity>({})
  const pending = new Map<string, AbortController>()
  let disposed = false

  function setActivity(id: string, state?: ActivityState): void {
    activity.update((draft) => {
      if (state === undefined) delete draft[id]
      else draft[id] = state
    })
  }

  async function classify(id: string, automatic: boolean, preserveSelection = false): Promise<void> {
    if (disposed) return
    const source = store.getSnapshot()
    if (!isBoard(source)) return
    const task = source.tasks.find(item => item.id === id)
    if (task === undefined) return
    const fingerprint = taskClassificationFingerprint(source, id)
    if (fingerprint === undefined) return
    const previous = pending.get(id)
    if (previous !== undefined) {
      if (!automatic) return
      // A reset can reuse an id while an older classification is still running.
      pending.delete(id)
      previous.abort()
    }
    const assigned = source.tags.filter(tag => task.tagIds.includes(tag.id))
    const candidates = source.tags.filter(tag => !task.tagIds.includes(tag.id))
    if (!automatic && candidates.length === 0) {
      setActivity(id, !automatic && source.tags.length === 0 ? 'classifyNoTags' : undefined)
      return
    }

    const input: TaskClassification = {
      title: task.title,
      notes: task.notes.map(note => note.text),
      assignedTags: assigned.map(({ name, description }) => ({ name, description })),
      candidates: candidates.map(({ name, description }) => ({ name, description })),
    }
    const enrichment = automatic ? taskEnrichmentContext(source, id) : undefined
    const controller = new AbortController()
    pending.set(id, controller)
    setActivity(id, 'classifying')

    function isCurrent(): boolean {
      const board = store.getSnapshot()
      return isBoard(board) && (enrichment === undefined
        ? taskClassificationFingerprint(board, id) === fingerprint
        : taskEnrichmentContext(board, id)?.fingerprint === enrichment.fingerprint)
    }

    try {
      if (enrichment !== undefined) {
        const result = await model.enrich(enrichment.input, controller.signal)
        if (!controller.signal.aborted && isCurrent()) {
          const patch = suggestedTaskPatch(enrichment, result, preserveSelection
            ? { start: enrichment.task.start, workspaceId: enrichment.task.workspaceId ?? null }
            : {})
          if (preserveSelection) delete patch.title
          await store.actions.enrichTask(id, patch, enrichment.fingerprint)
        }
      } else {
        const indexes = await model.classify(input, controller.signal)
        if (!controller.signal.aborted && isCurrent()) {
          const tagIds = indexes.flatMap(index => candidates[index]?.id ?? [])
          if (tagIds.length > 0) await store.actions.addTaskTags(id, tagIds, fingerprint)
        }
      }
      if (!controller.signal.aborted) setActivity(id)
    } catch {
      if (!controller.signal.aborted) setActivity(id, isCurrent() ? 'classifyFailed' : undefined)
    } finally {
      if (pending.get(id) === controller) pending.delete(id)
    }
  }

  return {
    activity,
    addTask(column: Column, title: string, date: string, tagIds: readonly string[], now: number): void {
      if (disposed || title.trim() === '' || !isBoard(store.getSnapshot())) return
      const id = store.actions.addTask(column, title, date, [...tagIds], now)
      if (typeof id === 'string') void classify(id, true)
      else if (id !== null) {
        void id.then(created => {
          if (created !== null) return classify(created, true)
        }, () => {})
      }
    },
    async addSelectionTask(title: string, workspaceId: string | null = null, now = Date.now()): Promise<string> {
      if (title.trim() === '') throw new Error('Enter a task title')
      if (!disposed) await ensureReady?.()
      if (disposed || !isBoard(store.getSnapshot())) throw new Error('Auto-todo workspace board is unavailable')
      const id = await store.actions.addSelectionTask(title, workspaceId, now)
      if (id === null) throw new Error('Auto-todo task could not be created')
      void classify(id, true, true)
      return id
    },
    classifyTask: (id: string) => classify(id, false),
    dispose() {
      disposed = true
      for (const controller of pending.values()) controller.abort()
      pending.clear()
    },
  }
}

export type TaskActions = Pick<ReturnType<typeof createTaskActions>, 'addTask' | 'classifyTask'>
