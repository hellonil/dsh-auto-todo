/** Native agent tools for the persistent Tasks board. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import { hostModule } from './host-dependencies.ts'
import {
  addTask, boardDate, inboxCompletionDate, isTaskCompleted, PRIORITIES, setCompleted, taskPriority, updateTask, visibleOn,
} from './client/board-model.ts'
import type { Board, Task, TaskDetails, TaskPatch } from './client/board-model.ts'

const { defineTool } = await hostModule<typeof import('@deepseek-ai/dsh-tools')>('@deepseek-ai/dsh-tools')

export interface AgentToolService {
  read(): Promise<Board>
  mutate<T>(operation: (board: Board, requests: Record<string, { taskId: string; fingerprint: string }>) => T): Promise<T>
}

type Agent = NonNullable<ReturnType<Context['agents']['currentInitiator']>>

const DAY = 86_400_000

function liveRoot(ctx: Context, agent: Agent | undefined): agent is Agent {
  const header = agent?.session?.header
  return agent !== undefined && header !== undefined && header.version === 4
    && header.origin === undefined && header.parentSession === undefined
    && (header.delegationDepth === undefined || header.delegationDepth === 0)
    && agent.status === 'running' && ctx.agents.get(agent.id) === agent
    && ctx.agents.currentInitiator() === agent
}

// rc.5 resolves tool visibility before it commits the step's user/messages.
// At execution require the actual open turn and a host-attested human message.
function manualTurn(ctx: Context, agent: Agent | undefined, preparing = false): boolean {
  try {
    if (!liveRoot(ctx, agent)) return false
    const events = agent.session.snapshotEvents()
    const seq = ctx.agents.turnBoundaryOf(agent.session).openTurnStartSeq
    if (seq === null || events[seq]?.type !== 'turn/start') return false
    let human = false
    for (let index = seq + 1; index < events.length; index += 1) {
      const event = events[index]
      if (event?.type !== 'user/message') continue
      // rc.5 also emits runtime-context messages, a source removed from newer declarations.
      const kind: string = event.data.source.kind
      if (kind === 'runtime-context') continue
      if (kind !== 'user') return false
      human = true
    }
    return human || preparing
  } catch {
    return false
  }
}

function authorize(ctx: Context, agent: Agent | undefined, signal: AbortSignal): void {
  signal.throwIfAborted()
  if (!manualTurn(ctx, agent)) {
    throw new Error('AUTO_TODO_MANUAL_SESSION_REQUIRED: 仅允许顶层主会话的手动用户轮次访问待办看板。')
  }
}

function checkDate(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined
  const timestamp = Date.parse(value + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')
    || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(field + ' 必须是真实日期，格式 YYYY-MM-DD。')
  }
  return value
}

function checkedText(value: string, field: string, max: number, allowEmpty = false): string {
  const text = value.trim()
  if ((!allowEmpty && text === '') || text.length > max) throw new Error(field + ' 长度无效。')
  return text
}

function getTask(board: Board, id: string): Task {
  const task = board.tasks.find(item => item.id === id)
  if (!task) throw new Error('AUTO_TODO_NOT_FOUND: 未找到任务 ID ' + id)
  return task
}

function versionOf(task: Task): number {
  return task.revision ?? 0
}

function checkVersion(task: Task, expected: number): void {
  if (!Number.isSafeInteger(expected) || expected < 0) throw new Error('expectedVersion 必须是非负安全整数。')
  if (versionOf(task) !== expected) {
    throw new Error('AUTO_TODO_VERSION_CONFLICT: 当前 version 为 ' + versionOf(task) + '，请重新读取任务。')
  }
}

const string = { type: 'string' } as const
const text = { ...string, required: true } as const
const integer = { type: 'integer', required: true } as const
const boolean = { type: 'boolean', required: true } as const
const column = { type: 'string', enum: ['must', 'optional'], description: 'must 为按日期的必须任务，optional 为全局收件箱。' } as const
const priority = { type: 'string', enum: PRIORITIES, description: 'P1 最高，P4 最低；默认 P3。' } as const
const recurrence = { type: 'string', enum: ['none', 'daily', 'weekday'] } as const
const strings = { type: 'array', items: string, required: true } as const
const date = { ...string, description: '上海本地日历日期 YYYY-MM-DD。' } as const
const occurrenceDateResult = { oneOf: [date, { type: 'null' }], required: true } as const
const nullableDate = { oneOf: [date, { type: 'null' }], description: '截止日期，null 表示清除。' } as const
const nullableTime = { oneOf: [string, { type: 'null' }], description: 'HH:mm，null 表示清除。' } as const
const detailFields = {
  background: { ...string, description: '背景，空字符串清除。' },
  nextStep: { ...string, description: '下一步，空字符串清除。' },
  acceptanceCriteria: { ...string, description: '验收标准，空字符串清除。' },
  blockedReason: { ...string, description: '阻塞原因，空字符串解除阻塞。' },
} as const
const details = { type: 'object', additionalProperties: false, properties: detailFields } as const
const patchFields = {
  workspaceId: { oneOf: [string, { type: 'null' }], description: '现有会话工作区 ID；null 使用默认工作区。' },
  title: string, column, priority, start: date, due: nullableDate, time: nullableTime, recurrence,
  tagIds: { type: 'array', items: string, description: '用现有标签 ID 替换全部标签，空数组清除。' },
  ...detailFields,
  progressEntry: { ...string, description: '追加一条进展，不覆盖既有进展。' },
} as const
const taskId = { ...text, description: '从看板工具读取的准确任务 ID。' } as const

function render(_args: unknown, value: unknown): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

const taskFields = {
  id: text, title: text, column: { ...column, required: true },
  priority: { ...priority, required: true },
  start: { ...date, required: true }, due: { ...nullableDate, required: true },
  time: { ...nullableTime, required: true }, recurrence: { ...recurrence, required: true },
  tagIds: strings, workspaceId: { ...patchFields.workspaceId, required: true }, version: integer, blocked: boolean,
} as const
const taskDetailSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    ...taskFields,
    details: { ...details, required: true },
    notes: { type: 'array', items: string, required: true },
    completedDates: strings,
    inboxCompletedOn: occurrenceDateResult,
    skippedDates: strings,
    extraDates: strings,
    progress: {
      type: 'array', required: true,
      items: {
        type: 'object', additionalProperties: false,
        properties: { at: integer, source: { type: 'string', enum: ['human', 'agent'], required: true }, text },
      },
    },
  },
} as const
const taskOutput = { schema: taskDetailSchema, render } as const

function blocked(task: Task): boolean {
  return Boolean(task.details?.blockedReason?.trim())
}

function summary(task: Task) {
  return {
    id: task.id, title: task.title, column: task.column, start: task.start, due: task.due,
    time: task.time, recurrence: task.recurrence, tagIds: task.tagIds, priority: taskPriority(task),
    workspaceId: task.workspaceId ?? null, version: versionOf(task), blocked: blocked(task),
  }
}

function detail(task: Task) {
  return {
    ...summary(task), details: task.details ?? {}, notes: task.notes.map(note => note.text),
    completedDates: task.completedDates, skippedDates: task.skippedDates, extraDates: task.extraDates,
    inboxCompletedOn: task.column === 'optional' ? inboxCompletionDate(task) : null,
    progress: task.progress ?? [],
  }
}

function checkRange(start: string, due: string | null): void {
  if (due !== null && start > due) throw new Error('开始日期不能晚于截止日期。')
}

function checkTags(board: Board, ids: string[] | undefined): void {
  if (ids === undefined) return
  for (const id of ids) {
    if (!board.tags.some(tag => tag.id === id)) throw new Error('未知标签 ID ' + id)
  }
}

function makePatch(args: Omit<TaskPatch, 'details'> & TaskDetails): TaskPatch {
  const patch: TaskPatch = {}
  if (args.workspaceId !== undefined) patch.workspaceId = args.workspaceId
  if (args.title !== undefined) patch.title = checkedText(args.title, 'title', 500)
  if (args.column !== undefined) patch.column = args.column
  if (args.priority !== undefined) patch.priority = args.priority
  if (args.start !== undefined) patch.start = checkDate(args.start, 'start')!
  if (args.due !== undefined) patch.due = args.due === null ? null : checkDate(args.due, 'due')!
  if (args.time !== undefined) {
    if (args.time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(args.time)) throw new Error('time 必须是 HH:mm 或 null。')
    patch.time = args.time
  }
  if (args.recurrence !== undefined) patch.recurrence = args.recurrence
  if (args.tagIds !== undefined) patch.tagIds = [...new Set(args.tagIds)]
  if (args.progressEntry !== undefined) patch.progressEntry = checkedText(args.progressEntry, 'progressEntry', 4000)
  for (const key of ['background', 'nextStep', 'acceptanceCriteria', 'blockedReason'] as const) {
    const value = args[key]
    if (value !== undefined) (patch.details ??= {})[key] = checkedText(value, key, 4000, true)
  }
  return patch
}

function containsKeyword(task: Task, keyword: string): boolean {
  return [task.title, ...Object.values(task.details ?? {}), ...task.notes.map(note => note.text),
    ...(task.progress ?? []).map(entry => entry.text)].some(value => value.toLowerCase().includes(keyword))
}

export function registerAgentTools(
  ctx: Context, service: AgentToolService,
  enrich?: (task: Task, explicit: TaskPatch, signal: AbortSignal) => Promise<Task | undefined>,
  hasWorkspace?: (id: string) => boolean,
): void {
  const admission = { when: ({ agent }: { agent: Agent }) => manualTurn(ctx, agent, true) }

  ctx.tools.register(defineTool({
    name: 'auto_todo_list',
    description: '查询 Tasks 看板：必须任务按日期返回发生记录，收件箱任务不受日期范围限制且只返回一次。可按栏、优先级、标签、完成、阻塞或文字筛选。',
    parameters: {
      startDate: date, endDate: date, column, priority,
      tag: { ...string, description: '匹配标签 ID 或完整标签名称（不区分大小写）。' },
      completed: { type: 'boolean', description: '筛选该日期的完成状态。' },
      blocked: { type: 'boolean' }, keyword: { ...string, description: '搜索标题、续做字段、备注和进展。' },
      offset: { type: 'integer', description: '分页偏移，默认 0。' },
      limit: { type: 'integer', description: '每页 1 到 100 条，默认 50。' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          startDate: text, endDate: text, total: integer, offset: integer, limit: integer,
          items: {
            type: 'array', required: true,
            items: {
              type: 'object', additionalProperties: false,
              properties: { ...taskFields, occurrenceDate: occurrenceDateResult, completed: boolean,
                nextStep: string, blockedReason: string },
            },
          },
        },
      },
      render,
    },
    async execute(args, exec) {
      authorize(ctx, exec.agent, exec.signal)
      const startDate = checkDate(args.startDate ?? args.endDate, 'startDate') ?? boardDate()
      const endDate = checkDate(args.endDate, 'endDate') ?? startDate
      const first = Date.parse(startDate + 'T00:00:00Z')
      const last = Date.parse(endDate + 'T00:00:00Z')
      if (last < first || last - first >= 366 * DAY) throw new Error('日期范围必须正序，且最多 366 天。')
      const offset = args.offset ?? 0
      const limit = args.limit ?? 50
      if (!Number.isSafeInteger(offset) || offset < 0 || limit < 1 || limit > 100) throw new Error('分页参数无效。')
      const board = await service.read()
      const tag = args.tag?.trim().toLowerCase()
      const tagIds = new Set(board.tags.filter(item => item.id.toLowerCase() === tag || item.name.toLowerCase() === tag).map(item => item.id))
      const keyword = args.keyword?.trim().toLowerCase()
      const ordered = board.tasks.filter(task => (args.column === undefined || task.column === args.column)
        && (args.priority === undefined || taskPriority(task) === args.priority)
        && (tag === undefined || task.tagIds.some(id => tagIds.has(id)))
        && (args.blocked === undefined || args.blocked === blocked(task))
        && (!keyword || containsKeyword(task, keyword)))
        .sort((a, b) => a.column.localeCompare(b.column) || a.order - b.order || a.id.localeCompare(b.id))
      const items: Array<ReturnType<typeof summary> & {
        occurrenceDate: string | null; completed: boolean; nextStep?: string; blockedReason?: string
      }> = []
      let total = 0
      function appendOccurrence(task: Task, occurrenceDate: string | null): void {
        const completed = isTaskCompleted(task, occurrenceDate ?? startDate)
        if (args.completed !== undefined && args.completed !== completed) return
        if (total >= offset && items.length < limit) {
          const { nextStep, blockedReason } = task.details ?? {}
          items.push({ ...summary(task), occurrenceDate, completed,
            ...(nextStep === undefined ? {} : { nextStep }),
            ...(blockedReason === undefined ? {} : { blockedReason }) })
        }
        total += 1
      }
      const dated = ordered.filter(task => task.column === 'must')
      for (let time = first; time <= last; time += DAY) {
        const occurrenceDate = new Date(time).toISOString().slice(0, 10)
        for (const task of dated) {
          if (visibleOn(task, occurrenceDate)) appendOccurrence(task, occurrenceDate)
        }
      }
      for (const task of ordered) {
        if (task.column === 'optional') appendOccurrence(task, null)
      }
      return { startDate, endDate, total, offset, limit, items }
    },
  }), admission)

  ctx.tools.register(defineTool({
    name: 'auto_todo_get',
    description: '按任务 ID 查看完整待办、备注、进展、重复规则和更新所用 version。',
    parameters: { id: taskId },
    output: taskOutput,
    async execute({ id }, exec) {
      authorize(ctx, exec.agent, exec.signal)
      return detail(getTask(await service.read(), id))
    },
  }), admission)

  ctx.tools.register(defineTool({
    name: 'auto_todo_create',
    description: '新建 Tasks 看板待办。只提供 title 即可，默认进入全局收件箱。需要安全重试时为同一次创建复用 requestId 和原参数。',
    parameters: {
      ...patchFields, title: { ...text, description: '任务标题。' },
      requestId: { ...string, description: '可选幂等键，每次独立创建使用新值。' },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: { task: { ...taskDetailSchema, required: true }, replayed: boolean },
      },
      render,
    },
    async execute({ requestId, ...args }, exec) {
      authorize(ctx, exec.agent, exec.signal)
      const patch = makePatch(args)
      const key = requestId === undefined ? undefined : checkedText(requestId, 'requestId', 160)
      if (key && !/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(key)) throw new Error('requestId 只接受字母、数字、点、下划线、冒号和短横线。')
      const fingerprint = JSON.stringify({ ...patch, tagIds: patch.tagIds?.slice().sort() })
      const result = await service.mutate((board, requests) => {
        authorize(ctx, exec.agent, exec.signal)
        if (key !== undefined && Object.hasOwn(requests, key)) {
          const existing = requests[key]!
          if (existing.fingerprint !== fingerprint) throw new Error('AUTO_TODO_REQUEST_ID_CONFLICT: requestId 已用于不同参数。')
          return { task: getTask(board, existing.taskId), replayed: true }
        }
        const now = Date.now()
        const start = patch.start ?? boardDate(now)
        checkRange(start, patch.due ?? null)
        checkTags(board, patch.tagIds)
        if (patch.workspaceId && !hasWorkspace?.(patch.workspaceId)) throw new Error('工作区不存在。')
        const id = addTask(board, patch.column ?? 'optional', patch.title!, start, patch.tagIds ?? [], now)!
        updateTask(board, id, patch, { source: 'agent', now })
        if (key !== undefined) {
          Object.defineProperty(requests, key, {
            value: { taskId: id, fingerprint }, enumerable: true, configurable: true, writable: true,
          })
        }
        return { task: getTask(board, id), replayed: false }
      })
      const enriched = !result.replayed
        ? await enrich?.(result.task, patch, exec.signal).catch(() => undefined)
        : undefined
      return { task: detail(enriched ?? result.task), replayed: result.replayed }
    },
  }), admission)

  ctx.tools.register(defineTool({
    name: 'auto_todo_update',
    description: '按 ID 和 expectedVersion 修改现有待办，须至少提供一个编辑字段。更新适用于整个任务。发生冲突时重新读取、核对后再写。',
    parameters: { id: taskId, expectedVersion: integer, ...patchFields },
    output: taskOutput,
    async execute({ id, expectedVersion, ...args }, exec) {
      authorize(ctx, exec.agent, exec.signal)
      const patch = makePatch(args)
      if (Object.keys(patch).length === 0) throw new Error('至少提供一个编辑字段。')
      const updated = await service.mutate(board => {
        authorize(ctx, exec.agent, exec.signal)
        const task = getTask(board, id)
        checkVersion(task, expectedVersion)
        checkRange(patch.start ?? task.start, patch.due === undefined ? task.due : patch.due)
        checkTags(board, patch.tagIds)
        if (patch.workspaceId && !hasWorkspace?.(patch.workspaceId)) throw new Error('工作区不存在。')
        updateTask(board, id, patch, { source: 'agent', now: Date.now() })
        return task
      })
      return detail(updated)
    },
  }), admission)

  ctx.tools.register(defineTool({
    name: 'auto_todo_set_completion',
    description: '按任务 ID 设置完成或未完成。必须任务只影响指定日期，收件箱任务全局生效。',
    parameters: {
      id: taskId, occurrenceDate: { ...date, description: '必须任务必填，收件箱任务请省略。' }, completed: boolean,
      expectedVersion: { type: 'integer', description: '可选，传入则核对当前任务版本。' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { id: text, occurrenceDate: occurrenceDateResult, completed: boolean, version: integer } },
      render,
    },
    async execute({ id, occurrenceDate, completed, expectedVersion }, exec) {
      authorize(ctx, exec.agent, exec.signal)
      checkDate(occurrenceDate, 'occurrenceDate')
      const task = await service.mutate(board => {
        authorize(ctx, exec.agent, exec.signal)
        const task = getTask(board, id)
        if (expectedVersion !== undefined) checkVersion(task, expectedVersion)
        if (task.column === 'must' && (occurrenceDate === undefined || !visibleOn(task, occurrenceDate))) {
          throw new Error('AUTO_TODO_OCCURRENCE_NOT_FOUND: 必须任务需要提供任务可见的日期。')
        }
        setCompleted(board, id, occurrenceDate ?? boardDate(), completed)
        return task
      })
      return { id, occurrenceDate: task.column === 'optional' ? null : occurrenceDate!, completed, version: versionOf(task) }
    },
  }), admission)
}
