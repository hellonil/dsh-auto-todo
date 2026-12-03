import { describe, expect, it, vi } from 'vitest'
import { createExecutionActions, submitTaskInChat, type ExecutionStatus } from '../src/client/execution-actions.ts'

const input = { taskId: 'task', date: '2026-11-30', workspaceId: 'workspace', text: 'Edited prompt', requestId: 'run-request' }
const run = { sessionId: 'session', workspaceId: input.workspaceId, requestId: input.requestId, status: 'starting' as const }

describe('task execution client', () => {
  it('registers the chat echo before sending and persists the accepted receipt', async () => {
    const send = vi.fn(async () => {})
    const begin = vi.fn(async () => ({ abandon: vi.fn(), send }))
    const finish = vi.fn(async () => ({ ...run, status: 'submitted' as const }))
    const deps = { prepare: vi.fn(async () => ({ run, proceed: true })), begin, finish }

    await expect(submitTaskInChat(input, deps)).resolves.toMatchObject({ status: 'submitted' })
    expect(begin).toHaveBeenCalledExactlyOnceWith('session', 'Edited prompt')
    expect(begin.mock.invocationCallOrder[0]!).toBeLessThan(send.mock.invocationCallOrder[0]!)
    expect(send.mock.invocationCallOrder[0]!).toBeLessThan(finish.mock.invocationCallOrder[0]!)
    expect(finish).toHaveBeenCalledExactlyOnceWith({ taskId: 'task', date: input.date, requestId: input.requestId, status: 'submitted' })

    deps.prepare.mockResolvedValueOnce({ run, proceed: false })
    await submitTaskInChat(input, deps)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('keeps updating from native session status when state RPCs fail', async () => {
    let snapshot = new Map([['session', { running: true, pendingInteraction: undefined as object | undefined }]])
    const listeners = new Set<() => void>()
    const actions = createExecutionActions({
      workspaceList: undefined,
      start: async () => run,
      open: () => {},
      async *observe() { throw new Error('unsupported stream') },
      async readState() { throw new Error('unsupported read') },
      statusSource: {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      },
    })
    const statuses: ExecutionStatus[] = []
    const stop = actions.watch('session', status => statuses.push(status))
    try {
      await Promise.resolve()
      snapshot = new Map([['session', { running: true, pendingInteraction: {} }]])
      for (const notify of listeners) notify()
      snapshot = new Map([['session', { running: false, pendingInteraction: undefined }]])
      for (const notify of listeners) notify()
      expect(statuses).toEqual(['running', 'waiting', 'finished'])
    } finally {
      stop()
    }
    expect(listeners.size).toBe(0)
  })
})
