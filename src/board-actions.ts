import {
  addNote, addTask, addTaskTags, applyDrop, boardDate, clearDay, deleteNote, deleteTag, deleteTask,
  dissolveGroup, moveToInspiration, renameGroup, resetBoard, saveTag, setCompleted,
  setInspirationStatus, setListHeight, setViewedDate, syncDay, togglePin, toggleTaskTag, updateNote, updateTask,
  type Board, type Column, type DragSubject, type DropTarget, type Inspiration, type TaskPatch,
} from './client/board-model.ts'
import type { TaskEnrichment, TaskSuggestions } from './types.ts'

/** Inputs used by classification, captured before sending the request. */
export function taskClassificationFingerprint(board: Board, id: string): string | undefined {
  const task = board.tasks.find(item => item.id === id)
  if (!task) return undefined
  return JSON.stringify([task.createdAt, task.title, task.notes.map(note => note.text), task.tagIds,
    board.tags.map(tag => [tag.id, tag.name, tag.description])])
}

export function taskEnrichmentContext(board: Board, id: string) {
  const task = board.tasks.find(item => item.id === id)
  if (!task) return undefined
  const candidates = board.tags.filter(tag => !task.tagIds.includes(tag.id))
  const labels = ({ name, description }: typeof candidates[number]) => ({ name, description })
  const input: TaskEnrichment = {
    title: task.title, notes: task.notes.map(note => note.text), start: task.start, column: task.column,
    assignedTags: board.tags.filter(tag => task.tagIds.includes(tag.id)).map(labels), candidates: candidates.map(labels),
  }
  const fingerprint = JSON.stringify([taskClassificationFingerprint(board, id), task.revision, task.start, task.due, task.column, task.time, task.priority, task.workspaceId])
  return { task, input, candidates, fingerprint }
}
export type TaskEnrichmentPatch = Pick<TaskPatch, 'title' | 'start' | 'due' | 'priority' | 'tagIds' | 'workspaceId'> & { description?: string }

export function suggestedTaskPatch(
  context: NonNullable<ReturnType<typeof taskEnrichmentContext>>, result: TaskSuggestions, explicit: TaskPatch = {},
): TaskEnrichmentPatch {
  const patch: TaskEnrichmentPatch = {}
  const selected = (result.tagIndexes ?? []).flatMap(index => context.candidates[index]?.id ?? [])
  if (explicit.tagIds === undefined && selected.length) patch.tagIds = [...new Set([...context.task.tagIds, ...selected])]
  if (result.title !== context.task.title && result.description) patch.title = result.title
  if (result.description) patch.description = result.description
  const start = explicit.start ?? result.start
  const due = explicit.due === undefined ? result.due ?? context.task.due : explicit.due
  if (due === null || start <= due) {
    if (explicit.start === undefined) patch.start = start
    if (explicit.due === undefined && result.due !== undefined) patch.due = result.due
  }
  if (explicit.workspaceId === undefined && result.workspaceId !== undefined) patch.workspaceId = result.workspaceId
  if (explicit.priority === undefined) patch.priority = result.priority
  return patch
}
/** Shared task mutations addressed by the two client views. */
export const boardActions = {
  addTask: (draft: Board, column: Column, title: string, date: string, tagIds: string[], now: number) => {
    const selected = new Set(tagIds)
    return addTask(draft, column, title, date, draft.tags.filter(tag => selected.has(tag.id)).map(tag => tag.id), now)
  },
  addSelectionTask: (draft: Board, title: string, workspaceId: string | null, now: number) => {
    const id = addTask(draft, 'must', title, boardDate(now), [], now)
    if (id !== null) updateTask(draft, id, { workspaceId })
    return id
  },
  setCompleted: (draft: Board, id: string, date: string, done: boolean) => { setCompleted(draft, id, date, done) },
  updateTask: (draft: Board, id: string, patch: TaskPatch) => { updateTask(draft, id, patch) },
  addNote: (draft: Board, taskId: string, text: string) => { addNote(draft, taskId, text) },
  updateNote: (draft: Board, taskId: string, noteId: string, text: string) => { updateNote(draft, taskId, noteId, text) },
  deleteNote: (draft: Board, taskId: string, noteId: string) => { deleteNote(draft, taskId, noteId) },
  toggleTaskTag: (draft: Board, taskId: string, tagId: string) => { toggleTaskTag(draft, taskId, tagId) },
  saveTag: (draft: Board, name: string, color: string, description: string, id?: string) => {
    saveTag(draft, { name, color, description, ...(id === undefined ? {} : { id }) })
  },
  deleteTag: (draft: Board, tagId: string) => { deleteTag(draft, tagId) },
  togglePin: (draft: Board, tagId: string) => { togglePin(draft, tagId) },
  deleteTask: (draft: Board, id: string) => { deleteTask(draft, id) },
  moveToInspiration: (draft: Board, id: string, now: number) => { moveToInspiration(draft, id, now) },
  setInspirationStatus: (draft: Board, id: string, status: Inspiration['status']) => { setInspirationStatus(draft, id, status) },
  addTaskTags: (draft: Board, id: string, tagIds: string[], fingerprint?: string) => {
    if (fingerprint === undefined || fingerprint === taskClassificationFingerprint(draft, id)) addTaskTags(draft, id, tagIds)
  },
  enrichTask: (draft: Board, id: string, { description, ...patch }: TaskEnrichmentPatch, fingerprint: string) => {
    const context = taskEnrichmentContext(draft, id)
    if (!context || context.fingerprint !== fingerprint) return
    if (patch.title !== undefined && patch.title !== context.task.title && !description?.trim()) return
    const original = context.task.title
    updateTask(draft, id, patch)
    if (description) {
      addNote(draft, id, description)
      if (context.task.title !== original && description.trim() !== original) addNote(draft, id, original)
    }
  },
  syncDay: (draft: Board, source: string, target: string) => { syncDay(draft, source, target) },
  clearDay: (draft: Board, date: string) => { clearDay(draft, date) },
  renameGroup: (draft: Board, id: string, title: string) => { renameGroup(draft, id, title) },
  dissolveGroup: (draft: Board, id: string) => { dissolveGroup(draft, id) },
  applyDrop: (draft: Board, subject: DragSubject, target: DropTarget, date?: string) => { applyDrop(draft, subject, target, date) },
  setViewedDate: (draft: Board, date: string) => { setViewedDate(draft, date) },
  setListHeight: (draft: Board, height: number, viewport: number) => { setListHeight(draft, height, viewport) },
  reset: (draft: Board, today: string) => { resetBoard(draft, today) },
}
