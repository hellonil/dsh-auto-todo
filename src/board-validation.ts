import { z } from 'zod'
import { boardActions } from './board-actions.ts'
import { DEFAULT_PRIORITY, inboxCompletionDate, PRIORITIES, type Board } from './client/board-model.ts'

const date = z.iso.date()
const time = z.iso.time({ precision: -1 })
const id = z.string().min(1)
const count = z.number().int().nonnegative()
const column = z.enum(['must', 'optional'])
const recurrence = z.enum(['none', 'daily', 'weekday'])
const priority = z.enum(PRIORITIES)
const run = z.object({
  requestId: id, workspaceId: id, sessionId: id.optional(), startedAt: count.optional(),
  status: z.enum(['starting', 'submitted', 'failed', 'uncertain']),
})
const status = z.enum(['normal', 'archived'])
const ids = z.array(id)
const dates = z.array(date)
const details = z.strictObject({
  background: z.string().optional(), nextStep: z.string().optional(),
  acceptanceCriteria: z.string().optional(), blockedReason: z.string().optional(),
})
const patch = z.strictObject({
  workspaceId: id.nullable().optional(),
  title: z.string().optional(), start: date.optional(), due: date.nullable().optional(),
  time: z.union([time, z.literal('')]).nullable().optional(), recurrence: recurrence.optional(),
  column: column.optional(), priority: priority.optional(), tagIds: ids.optional(), details: details.optional(), progressEntry: z.string().optional(),
})
const task = z.object({
  id, title: z.string(), workspaceId: id.nullable().optional(), column, start: date, due: date.nullable(), time: time.nullable(), recurrence,
  priority: priority.default(DEFAULT_PRIORITY), inboxCompletedOn: date.nullable().optional(),
  runs: z.record(z.union([z.literal('inbox'), date]), run).optional(),
  tagIds: ids, notes: z.array(z.object({ id, text: z.string() })),
  completedDates: dates, skippedDates: dates, extraDates: dates, order: count, groupId: id.nullable(), createdAt: count,
  revision: count.optional(), details: details.optional(),
  progress: z.array(z.object({ at: count, source: z.enum(['human', 'agent']), text: z.string() })).optional(),
})
const board = z.object({
  version: z.literal(1), seq: count, viewedDate: date, listHeight: z.number().nonnegative(),
  tasks: z.array(task), groups: z.array(z.object({ id, title: z.string(), column, order: count })),
  tags: z.array(z.object({ id, name: z.string(), color: z.string(), description: z.string(), pinned: z.boolean() })),
  inspiration: z.array(z.object({ id, title: z.string(), body: z.string(), status, movedAt: count })),
})
const drop = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('insert'), column, index: count }),
  z.object({ kind: z.literal('append'), column }),
  z.object({ kind: z.literal('child'), groupId: id, index: count }),
  z.object({ kind: z.literal('pair'), taskId: id }),
  z.object({ kind: z.literal('join'), groupId: id }),
])
const argumentsByAction = {
  addTask: z.tuple([column, z.string(), date, ids, count]),
  addSelectionTask: z.tuple([z.string().trim().min(1), id.nullable(), count.max(8_640_000_000_000_000)]),
  setCompleted: z.tuple([id, date, z.boolean()]),
  updateTask: z.tuple([id, patch, date.optional()]),
  addNote: z.tuple([id, z.string()]),
  updateNote: z.tuple([id, id, z.string()]),
  deleteNote: z.tuple([id, id]),
  toggleTaskTag: z.tuple([id, id]),
  saveTag: z.tuple([z.string(), z.string(), z.string(), id.optional()]),
  deleteTag: z.tuple([id]),
  togglePin: z.tuple([id]),
  deleteTask: z.tuple([id]),
  moveToInspiration: z.tuple([id, count]),
  setInspirationStatus: z.tuple([id, status]),
  addTaskTags: z.tuple([id, ids, z.string().optional()]),
  enrichTask: z.tuple([id, z.strictObject({
    title: z.string().trim().min(1).max(500).optional(), description: z.string().trim().min(1).max(4000).optional(),
    start: date.optional(), due: date.optional(), priority: priority.optional(), tagIds: ids.optional(), workspaceId: id.optional(),
  }), z.string()]),
  syncDay: z.tuple([date, date]),
  clearDay: z.tuple([date]),
  renameGroup: z.tuple([id, z.string()]),
  dissolveGroup: z.tuple([id]),
  applyDrop: z.tuple([z.object({ kind: z.enum(['task', 'group']), id }), drop, date.optional()]),
  setViewedDate: z.tuple([date]),
  setListHeight: z.tuple([z.number(), z.number()]),
  reset: z.tuple([date]),
} satisfies Record<keyof typeof boardActions, z.ZodType>

const operation = z.strictObject({ name: z.enum(Object.keys(argumentsByAction) as (keyof typeof boardActions)[]), args: z.array(z.unknown()) })

/** Format used by the original LocalStorage board and the new host board. */
export function decodeBoard(value: unknown): Board {
  const parsed = board.parse(value) as Board
  const groups = new Map(parsed.groups.map(group => [group.id, group]))
  const tags = new Set(parsed.tags.map(tag => tag.id))
  const collections = [parsed.tasks, parsed.groups, parsed.tags, parsed.inspiration,
    ...parsed.tasks.map(item => item.notes)]
  for (const entities of collections) {
    if (new Set(entities.map(item => item.id)).size !== entities.length) throw new Error('Duplicate IDs in the board')
  }
  for (const item of parsed.tasks) {
    if (item.due !== null && item.due < item.start) throw new Error('Invalid task date range')
    if (item.column === 'optional' && item.inboxCompletedOn === undefined) item.inboxCompletedOn = inboxCompletionDate(item)
    if (item.groupId !== null && groups.get(item.groupId)?.column !== item.column) throw new Error('Invalid task group')
    if (item.tagIds.some(tag => !tags.has(tag))) throw new Error('Missing task tag')
  }
  return parsed
}

/** Parse RPC input before acquiring the write lock. */
export function decodeBoardCommand(json: string, hasWorkspace?: (id: string) => boolean) {
  const { name, args } = operation.parse(JSON.parse(json))
  const validated = argumentsByAction[name].parse(args)
  const input = validated[1]
  const workspaceId = name === 'addSelectionTask' ? input
    : (name === 'updateTask' || name === 'enrichTask') && input && typeof input === 'object' && 'workspaceId' in input
      ? input.workspaceId : undefined
  if (typeof workspaceId === 'string' && hasWorkspace && !hasWorkspace(workspaceId)) throw new Error('Unknown task workspace')
  return { name, args: validated, apply: (draft: Board) =>
    Reflect.apply(boardActions[name], undefined, [draft, ...validated]) as string | null | void }
}

export function decodeBoardOperation(json: string, hasWorkspace?: (id: string) => boolean) {
  return decodeBoardCommand(json, hasWorkspace).apply
}
