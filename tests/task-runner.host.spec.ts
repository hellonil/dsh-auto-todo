import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { HostBoard } from '../src/host-board.ts'
import { addTask, emptyBoard, getTaskRun } from '../src/client/board-model.ts'
import { decodeTaskRunRequest, startTaskRun } from '../src/task-runner.ts'

async function setup(column: 'must' | 'optional' = 'must') {
  const directory = await mkdtemp(join(tmpdir(), 'auto-todo-test-'))
  onTestFinished(async () => { await rm(directory, { recursive: true, force: true }) })
  const date = '2026-11-30'
  const board = new HostBoard(directory)
  const draft = emptyBoard(date)
  const taskId = addTask(draft, column, 'Original', date, [], 100)!
  await board.import(JSON.stringify(draft))
  return { board, input: { taskId, date, workspaceId: 'target', text: 'Edited instructions', requestId: randomUUID() } }
}

describe('task execution', () => {
  it('queues one native notification with the edited instructions across concurrent tabs', async () => {
    const { board, input } = await setup()
    expect(() => decodeTaskRunRequest(JSON.stringify({ ...input, text: '  ' }))).toThrow()
    const hasWorkspace = vi.fn(() => true)
    const create = vi.fn(async () => {
      expect(getTaskRun((await board.read()).tasks[0]!, input.date)?.status).toBe('starting')
      return 'new-session'
    })
    const resolveAgent = vi.fn(async () => {
      expect(getTaskRun((await board.read()).tasks[0]!, input.date)?.sessionId).toBe('new-session')
      return { agent: { followup } }
    })
    const followup = vi.fn()
    const sessions = { hasWorkspace, hasSession: () => false, create, resolveAgent }
    await Promise.all([startTaskRun(board, sessions, input), startTaskRun(board, sessions, { ...input, requestId: randomUUID() })])
    expect(create).toHaveBeenCalledExactlyOnceWith('target')
    expect(resolveAgent).toHaveBeenCalledExactlyOnceWith('new-session')
    expect(followup).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      source: { kind: 'auto-todo', requestId: expect.any(String) },
      content: [{ type: 'text', text: 'Edited instructions' }],
    }))
    expect((await board.read()).tasks[0]!.title).toBe('Original')
    expect(getTaskRun((await board.read()).tasks[0]!, input.date)).toMatchObject({ status: 'submitted', sessionId: 'new-session' })
    expect(getTaskRun((await board.read()).tasks[0]!, '2026-12-01')).toBeUndefined()
  })

  it('uses a selected workspace session without creating one or notifying twice', async () => {
    const { board, input } = await setup()
    const followup = vi.fn()
    const create = vi.fn(async () => 'new-session')
    const resolveAgent = vi.fn(async () => ({ agent: { followup } }))
    const sessions = { hasWorkspace: () => true, hasSession: (workspaceId: string, sessionId: string) => workspaceId === 'target' && sessionId === 'existing-session', create, resolveAgent }
    const request = decodeTaskRunRequest(JSON.stringify({ ...input, sessionId: 'existing-session' }))
    await Promise.all([startTaskRun(board, sessions, request), startTaskRun(board, sessions, request)])
    const result = await startTaskRun(board, sessions, request)
    expect(result).toMatchObject({ status: 'submitted', sessionId: 'existing-session' })
    expect(create).not.toHaveBeenCalled()
    expect(resolveAgent).toHaveBeenCalledExactlyOnceWith('existing-session')
    expect(followup).toHaveBeenCalledOnce()
  })

  it('rejects a selected session outside the requested workspace before reserving', async () => {
    const { board, input } = await setup()
    const sessions = { hasWorkspace: () => true, hasSession: () => false, create: vi.fn(), resolveAgent: vi.fn() }
    await expect(startTaskRun(board, sessions, { ...input, sessionId: 'foreign-session' })).rejects.toThrow('selected session')
    expect(sessions.create).not.toHaveBeenCalled()
    expect(sessions.resolveAgent).not.toHaveBeenCalled()
    expect(getTaskRun((await board.read()).tasks[0]!, input.date)).toBeUndefined()
  })

  it('retries a definitely rejected agent lookup in the same session, even when viewing another inbox date', async () => {
    const { board, input } = await setup('optional')
    const create = vi.fn(async () => 'new-session')
    const followup = vi.fn()
    const resolveAgent = vi.fn<Parameters<typeof startTaskRun>[1]['resolveAgent']>()
      .mockResolvedValue({ agent: { followup } })
      .mockResolvedValueOnce({ error: { code: 'session/writer-held' } })
    const sessions = { hasWorkspace: () => true, hasSession: () => true, create, resolveAgent }
    await expect(startTaskRun(board, sessions, input)).resolves.toMatchObject({ status: 'failed', sessionId: 'new-session' })
    const retry = { ...input, date: '2026-12-01', requestId: randomUUID() }
    await expect(startTaskRun(board, sessions, { ...retry, sessionId: 'other-session' })).rejects.toThrow('Retry must use')
    await expect(startTaskRun(board, sessions, { ...retry, workspaceId: 'other-workspace' })).rejects.toThrow('Retry must use')
    await expect(startTaskRun(board, sessions, input)).resolves.toMatchObject({ status: 'failed' })
    await expect(startTaskRun(board, sessions, retry))
      .resolves.toMatchObject({ status: 'submitted', sessionId: 'new-session' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(resolveAgent).toHaveBeenCalledTimes(2)
    expect(followup).toHaveBeenCalledTimes(1)
  })

  it('does not notify a reused session removed from the workspace during agent resolution', async () => {
    const { board, input } = await setup()
    const hasSession = vi.fn(() => true)
    const followup = vi.fn()
    const create = vi.fn()
    const resolveAgent = vi.fn(async () => {
      hasSession.mockReturnValue(false)
      return { agent: { followup } }
    })
    const sessions = { hasWorkspace: () => true, hasSession, create, resolveAgent }
    await expect(startTaskRun(board, sessions, { ...input, sessionId: 'existing-session' }))
      .resolves.toMatchObject({ status: 'failed', sessionId: 'existing-session' })
    expect(create).not.toHaveBeenCalled()
    expect(followup).not.toHaveBeenCalled()
  })

  it('does not retry an uncertain creation', async () => {
    const { board, input } = await setup()
    const create = vi.fn(async () => { throw new Error('lost response') })
    const resolveAgent = vi.fn(async () => ({ agent: { followup: vi.fn() } }))
    const sessions = { hasWorkspace: () => true, hasSession: () => true, create, resolveAgent }
    await expect(startTaskRun(board, sessions, input)).resolves.toMatchObject({ status: 'uncertain' })
    await expect(startTaskRun(board, sessions, { ...input, requestId: randomUUID() })).resolves.toMatchObject({ status: 'uncertain' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(resolveAgent).not.toHaveBeenCalled()
  })
})