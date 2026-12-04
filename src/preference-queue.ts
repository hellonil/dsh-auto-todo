import { isTaskCompleted, taskPriority, type Board, type Task } from './client/board-model.ts'

const WINDOW_MS = 5 * 60_000
const MAX_BATCH_CHARS = 16_000

type Field = 'title' | 'description' | 'tags' | 'start' | 'due' | 'priority' | 'workspace' | 'completed'
type Value = string | boolean | null | readonly string[]
type Change = { field: Field; before: Value; after: Value; date?: string }

export type Correction = {
  taskId: string
  context?: { title?: string; column: Task['column']; start: string }
  changes: readonly Change[]
}

function tagNames(board: Board, task: Task): string[] {
  const ids = new Set(task.tagIds)
  return board.tags.filter(tag => ids.has(tag.id)).map(tag => tag.name).sort()
}

export function captureCorrection(before: Board, after: Board, name: string, args: readonly unknown[]): Correction | undefined {
  const [taskId, input] = args
  if (typeof taskId !== 'string') return
  if (!['updateTask', 'addNote', 'updateNote', 'deleteNote', 'toggleTaskTag', 'setCompleted'].includes(name)) return
  const previous = before.tasks.find(task => task.id === taskId)
  const next = after.tasks.find(task => task.id === taskId)
  if (!previous || !next) return

  const changes: Change[] = []
  function change(field: Field, from: Value, to: Value, date?: string): void {
    if (JSON.stringify(from) !== JSON.stringify(to)) {
      changes.push({ field, before: from, after: to, ...(date === undefined ? {} : { date }) })
    }
  }
  function tags(fromTask: Task, toTask: Task): void {
    const from = [...new Set(fromTask.tagIds)].sort()
    const to = [...new Set(toTask.tagIds)].sort()
    if (JSON.stringify(from) !== JSON.stringify(to)) {
      changes.push({ field: 'tags', before: tagNames(before, fromTask), after: tagNames(after, toTask) })
    }
  }

  switch (name) {
    case 'updateTask': {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return
      if (Object.hasOwn(input, 'title')) change('title', previous.title, next.title)
      if (Object.hasOwn(input, 'tagIds')) tags(previous, next)
      if (Object.hasOwn(input, 'start')) change('start', previous.start, next.start)
      if (Object.hasOwn(input, 'due')) change('due', previous.due, next.due)
      if (Object.hasOwn(input, 'priority')) change('priority', taskPriority(previous), taskPriority(next))
      if (Object.hasOwn(input, 'workspaceId')) change('workspace', previous.workspaceId ?? null, next.workspaceId ?? null)
      break
    }
    case 'addNote':
    case 'updateNote':
    case 'deleteNote':
      change('description', previous.notes.map(note => note.text), next.notes.map(note => note.text))
      break
    case 'toggleTaskTag':
      tags(previous, next)
      break
    case 'setCompleted':
      if (typeof input !== 'string' || typeof args[2] !== 'boolean') return
      change('completed', isTaskCompleted(previous, input), isTaskCompleted(next, input), next.column === 'must' ? input : undefined)
      break
  }
  if (changes.length === 0) return
  return {
    taskId,
    context: {
      ...(changes.some(change => change.field === 'title') ? {} : { title: next.title }),
      column: next.column,
      start: next.start,
    },
    changes,
  }
}

export function serializeCorrectionBatch(batch: readonly Correction[], workspaceLabel?: (id: string) => string | undefined): string {
  const tasks = new Map<string, string>()
  const workspaces = new Map<string, string>()
  function alias(values: Map<string, string>, id: string, prefix: string): string {
    let label = values.get(id)
    if (label === undefined) {
      label = prefix + (values.size + 1)
      values.set(id, label)
    }
    return label
  }
  function project(field: Field, value: Value, limit: number): Value {
    if (typeof value === 'string') {
      if (field === 'workspace') {
        const label = workspaceLabel?.(value)?.trim()
        return label && label !== value ? label.slice(0, limit) : alias(workspaces, value, 'workspace-')
      }
      return field === 'title' || field === 'description' || field === 'tags' ? value.slice(0, limit) : value
    }
    if (Array.isArray(value)) return value.map(text => text.slice(0, limit))
    return value
  }
  for (const limit of [500, 160, 48, 16]) {
    const entries: string[] = []
    let size = 2
    for (const event of batch) {
      const task = alias(tasks, event.taskId, 'task-')
      const changes = event.changes.map(({ field, before, after, date }) => ({
        field, before: project(field, before, limit), after: project(field, after, limit), ...(date === undefined ? {} : { date }),
      }))
      const context = event.context && {
        title: event.context.title?.slice(0, limit), column: event.context.column, start: event.context.start,
      }
      const entry = JSON.stringify({ task, context, changes })
      size += entry.length + (entries.length === 0 ? 0 : 1)
      if (size > MAX_BATCH_CHARS) break
      entries.push(entry)
    }
    if (entries.length === batch.length) return '[' + entries.join(',') + ']'
  }
  throw new Error('AutoToDo correction batch exceeds prompt size limit')
}

export class PreferenceQueue {
  private enabled = true
  private disposed = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private deadline: number | undefined
  private gathering: Correction[] = []
  private ready: Correction[][] = []
  private active: AbortController | undefined

  constructor(
    private readonly process: (batch: readonly Correction[], signal: AbortSignal) => Promise<void>,
    private readonly onError?: () => void,
  ) {}

  enqueue(correction: Correction): void {
    if (this.disposed || !this.enabled) return
    const now = performance.now()
    if (this.deadline !== undefined && now >= this.deadline) this.sealWindow()
    this.gathering.push(correction)
    if (this.deadline === undefined) {
      this.deadline = now + WINDOW_MS
      this.scheduleWindow()
    }
    this.startNext()
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed || this.enabled === enabled) return
    this.enabled = enabled
    if (enabled) return
    clearTimeout(this.timer)
    this.timer = undefined
    this.deadline = undefined
    this.gathering = []
    this.ready = []
    this.active?.abort()
  }

  dispose(): void {
    this.setEnabled(false)
    this.disposed = true
  }

  private scheduleWindow(): void {
    const deadline = this.deadline
    if (deadline === undefined) return
    this.timer = setTimeout(() => {
      if (performance.now() < deadline) {
        this.scheduleWindow()
        return
      }
      this.sealWindow()
      this.startNext()
    }, Math.max(0, Math.ceil(deadline - performance.now())))
  }

  private sealWindow(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.deadline = undefined
    this.ready.push(this.gathering)
    this.gathering = []
  }

  private startNext(): void {
    if (!this.enabled || this.disposed || this.active) return
    const batch = this.ready.shift()
    if (!batch) return
    const controller = new AbortController()
    this.active = controller
    void this.run(batch, controller)
  }

  private async run(batch: readonly Correction[], controller: AbortController): Promise<void> {
    try {
      await this.process(batch, controller.signal)
    } catch {
      if (!controller.signal.aborted) {
        try { this.onError?.() } catch {}
      }
    } finally {
      this.active = undefined
      this.startNext()
    }
  }
}
