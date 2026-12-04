import type { UserMessage } from '@deepseek-ai/dsh-llm'
import { hostModule } from './host-dependencies.ts'
import { z } from 'zod'
import { taskRunKey, visibleOn, type TaskRun } from './client/board-model.ts'
import type { HostBoard } from './host-board.ts'

const requestSchema = z.strictObject({
  taskId: z.string().min(1).max(256),
  date: z.iso.date(),
  workspaceId: z.string().min(1).max(256),
  text: z.string().trim().min(1).max(32_000),
  requestId: z.uuid(),
  sessionId: z.string().min(1).max(256).optional(),
})

export type TaskRunRequest = z.infer<typeof requestSchema>

export function decodeTaskRunRequest(json: string): TaskRunRequest {
  if (json.length > 200_000) throw new Error('Task execution request is too large')
  return requestSchema.parse(JSON.parse(json))
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'auto-todo': { kind: 'auto-todo'; requestId: string }
  }
}

const { createUserMessage } = await hostModule<typeof import('@deepseek-ai/dsh-llm')>('@deepseek-ai/dsh-llm')

interface SessionOperations {
  hasWorkspace(workspaceId: string): boolean
  hasSession(workspaceId: string, sessionId: string): boolean
  create(workspaceId: string): Promise<string>
  resolveAgent(sessionId: string): Promise<{ agent: { followup(message: UserMessage): void } } | { error: unknown }>
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code : undefined
}

function attachedSessionFrom(error: unknown): string | undefined {
  if (errorCode(error) !== 'session/workspace-attach-failed' || typeof error !== 'object' || error === null || !('details' in error)) return
  const details = error.details
  if (typeof details === 'object' && details !== null && 'sessionId' in details && typeof details.sessionId === 'string') return details.sessionId
}

const definiteCreateFailures = new Set(['workspace/not-found', 'gateway/bad-request', 'session/preset-not-found'])
const definiteResolveFailures = new Set(['gateway/bad-request', 'session/model-unavailable', 'session/writer-held', 'session/agent-busy', 'session/not-found'])

async function prepareTaskRun(board: HostBoard, sessions: SessionOperations, input: TaskRunRequest): Promise<{ run: TaskRun; proceed: boolean; reuse?: boolean }> {
  const { taskId, date, workspaceId, requestId, sessionId: requestedSessionId } = input
  const reservation = await board.mutate(draft => {
    const task = draft.tasks.find(item => item.id === taskId)
    if (!task || !visibleOn(task, date)) throw new Error('This task is no longer in the selected list')
    const key = taskRunKey(task, date)
    const existing = task.runs?.[key]
    if (existing && (existing.requestId === requestId || existing.status !== 'failed')) return { run: existing, proceed: false }
    if (existing?.sessionId && (existing.workspaceId !== workspaceId ||
        (requestedSessionId !== undefined && requestedSessionId !== existing.sessionId))) {
      throw new Error('Retry must use the existing session and workspace')
    }
    if (!sessions.hasWorkspace(workspaceId)) throw new Error('The selected workspace is unavailable')
    const sessionId = existing?.sessionId ?? requestedSessionId
    if (sessionId && !sessions.hasSession(workspaceId, sessionId)) {
      throw new Error('The selected session is unavailable in this workspace')
    }
    const run: TaskRun = {
      requestId, workspaceId, status: 'starting', startedAt: Date.now(),
      ...(sessionId ? { sessionId } : {}),
    }
    ;(task.runs ??= {})[key] = run
    return { run, proceed: true, reuse: Boolean(sessionId) }
  })
  if (!reservation.proceed) return reservation

  const persist = (changes: Partial<TaskRun>) => updateTaskRun(board, input, changes)

  let sessionId = reservation.run.sessionId
  if (!sessionId) {
    try {
      sessionId = await sessions.create(workspaceId)
    } catch (error) {
      const created = attachedSessionFrom(error)
      const run = await persist({
        status: definiteCreateFailures.has(errorCode(error) ?? '') ? 'failed' : 'uncertain',
        ...(created ? { sessionId: created } : {}),
      })
      return { run, proceed: false }
    }
    return { run: await persist({ sessionId }), proceed: true }
  }
  return reservation
}

function updateTaskRun(board: HostBoard, input: Pick<TaskRunRequest, 'taskId' | 'date' | 'requestId'>, changes: Partial<TaskRun>) {
  return board.mutate(draft => {
    const task = draft.tasks.find(item => item.id === input.taskId)
    const run = task?.runs?.[taskRunKey(task, input.date)]
    if (!run || run.requestId !== input.requestId) throw new Error('The task execution reservation no longer exists')
    if (run.status === 'starting') Object.assign(run, changes)
    return run
  })
}

export async function startTaskRun(board: HostBoard, sessions: SessionOperations, input: TaskRunRequest): Promise<TaskRun> {
  const { run, proceed, reuse } = await prepareTaskRun(board, sessions, input)
  if (!proceed || !run.sessionId) return run
  let status: 'submitted' | 'failed' | 'uncertain' = 'submitted'
  try {
    const target = await sessions.resolveAgent(run.sessionId)
    if ('error' in target) throw target.error
    // Agent resolution may resume a session, so verify membership again before delivery.
    if (reuse && !sessions.hasSession(run.workspaceId, run.sessionId)) {
      return updateTaskRun(board, input, { status: 'failed' })
    }
    // A non-human inbox item wakes the next turn and becomes the native notification card.
    target.agent.followup(createUserMessage({
      content: [{ type: 'text', text: input.text }],
      source: { kind: 'auto-todo', requestId: input.requestId },
    }))
  } catch (error) {
    status = definiteResolveFailures.has(errorCode(error) ?? '') ? 'failed' : 'uncertain'
  }
  return updateTaskRun(board, input, { status })
}
