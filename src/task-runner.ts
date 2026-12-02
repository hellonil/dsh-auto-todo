import { z } from 'zod'
import { taskRunKey, visibleOn, type TaskRun } from './client/board-model.ts'
import type { HostBoard } from './host-board.ts'

const requestSchema = z.strictObject({
  taskId: z.string().min(1).max(256),
  date: z.iso.date(),
  workspaceId: z.string().min(1).max(256),
  text: z.string().trim().min(1).max(32_000),
  requestId: z.uuid(),
})

export type TaskRunRequest = z.infer<typeof requestSchema>

export function decodeTaskRunRequest(json: string): TaskRunRequest {
  if (json.length > 200_000) throw new Error('Task execution request is too large')
  return requestSchema.parse(JSON.parse(json))
}

interface SessionOperations {
  hasWorkspace(workspaceId: string): boolean
  create(workspaceId: string): Promise<string>
  prompt(sessionId: string, requestId: string, text: string): Promise<void>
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
const definitePromptFailures = new Set(['gateway/bad-request', 'session/model-unavailable', 'session/writer-held', 'session/agent-busy'])

export async function startTaskRun(board: HostBoard, sessions: SessionOperations, input: TaskRunRequest): Promise<TaskRun> {
  const { taskId, date, workspaceId, text, requestId } = input
  const reservation = await board.mutate(draft => {
    const task = draft.tasks.find(item => item.id === taskId)
    if (!task || !visibleOn(task, date)) throw new Error('This task is no longer in the selected list')
    const key = taskRunKey(task, date)
    const existing = task.runs?.[key]
    if (existing && (existing.requestId === requestId || existing.status !== 'failed')) return { key, run: existing, proceed: false }
    if (existing?.sessionId && existing.workspaceId !== workspaceId) throw new Error('Retry must use the existing session and workspace')
    if (!sessions.hasWorkspace(workspaceId)) throw new Error('The selected workspace is unavailable')
    const run: TaskRun = {
      requestId, workspaceId, status: 'starting', startedAt: Date.now(),
      ...(existing?.sessionId ? { sessionId: existing.sessionId } : {}),
    }
    ;(task.runs ??= {})[key] = run
    return { key, run, proceed: true }
  })
  if (!reservation.proceed) return reservation.run

  const persist = (changes: Partial<TaskRun>) => board.mutate(draft => {
    const task = draft.tasks.find(item => item.id === taskId)
    const run = task?.runs?.[reservation.key]
    if (!run || run.requestId !== requestId) throw new Error('The task execution reservation no longer exists')
    Object.assign(run, changes)
    return run
  })

  let sessionId = reservation.run.sessionId
  if (!sessionId) {
    try {
      sessionId = await sessions.create(workspaceId)
    } catch (error) {
      const created = attachedSessionFrom(error)
      return persist({
        status: definiteCreateFailures.has(errorCode(error) ?? '') ? 'failed' : 'uncertain',
        ...(created ? { sessionId: created } : {}),
      })
    }
    await persist({ sessionId })
  }

  try {
    await sessions.prompt(sessionId, requestId, text)
  } catch (error) {
    return persist({ status: definitePromptFailures.has(errorCode(error) ?? '') ? 'failed' : 'uncertain' })
  }
  return persist({ status: 'submitted' })
}
