import { describe, expect, it, vi } from 'vitest'
import { createExecutionActions, executionStatus, type ExecutionStatus } from '../src/client/execution-actions.ts'

const input = { taskId: 'task', date: '2026-11-30', workspaceId: 'workspace', text: 'Edited prompt', requestId: 'run-request' }
const run = { sessionId: 'session', workspaceId: input.workspaceId, requestId: input.requestId, status: 'starting' as const }

describe('task execution client', () => {
  it('distinguishes queued work, pending input, idle sessions and unknown state', () => {
    expect(executionStatus({ running: false, queued: true, waiting: false })).toBe('queued')
    expect(executionStatus({ running: true, queued: false, waiting: true })).toBe('waiting')
    expect(executionStatus({ running: false, queued: false, waiting: false })).toBe('finished')
    expect(executionStatus(null)).toBe('unknown')
    expect(executionStatus({ running: false, queued: false, waiting: false, outcome: 'succeeded' })).toBe('succeeded')
    expect(executionStatus({ running: false, queued: false, waiting: false, outcome: 'failed' })).toBe('failed')
  })

  it('filters archived sessions while preserving stable workspace snapshots', () => {
    const items = [{ workspaceId: 'workspace', title: 'Workspace', path: '/workspace', sessionIds: ['first', 'second'] }]
    let snapshot = { items, state: 'idle', archivedSessionIds: ['first'] }
    const actions = createExecutionActions({
      workspaceList: { getSnapshot: () => snapshot, subscribe: () => () => {} },
      start: async () => run, open: () => {}, readState: async () => null,
    })
    const initial = actions.list.getSnapshot()
    expect(initial?.[0]?.sessionIds).toEqual(['second'])
    expect(actions.list.getSnapshot()).toBe(initial)
    snapshot = { ...snapshot, archivedSessionIds: [] }
    expect(actions.list.getSnapshot()?.[0]?.sessionIds).toEqual(['first', 'second'])
  })

  it('recovers from an unavailable read without requiring the native session status service', async () => {
    vi.useFakeTimers()
    const readState = vi.fn<Parameters<typeof createExecutionActions>[0]['readState']>()
      .mockRejectedValueOnce(new Error('connection unavailable'))
      .mockResolvedValueOnce({ running: true, queued: false, waiting: false })
      .mockResolvedValue({ running: false, queued: false, waiting: false })
    const actions = createExecutionActions({ workspaceList: undefined, start: async () => run, open: () => {}, readState })
    const statuses: ExecutionStatus[] = []
    actions.watch('session', status => statuses.push(status))
    try {
      await vi.advanceTimersByTimeAsync(4_000)
      expect(statuses).toEqual(['unknown', 'running', 'finished'])
    } finally {
      actions.dispose()
      vi.useRealTimers()
    }
  })

  it('keeps updating from native session status when state RPCs fail', async () => {
    let snapshot = new Map([['session', { running: true, pendingInteraction: undefined as object | undefined }]])
    const listeners = new Set<() => void>()
    const actions = createExecutionActions({
      workspaceList: undefined,
      start: async () => run,
      open: () => {},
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
