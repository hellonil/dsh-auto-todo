import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { HostBoard } from '../src/host-board.ts'
import { addTask, emptyBoard, getTaskRun } from '../src/client/board-model.ts'
import { decodeTaskRunRequest, finishTaskRun, prepareTaskRun, startTaskRun } from '../src/task-runner.ts'

async function setup(column: 'must' | 'optional' = 'must') {
  const directory = await mkdtemp(join(tmpdir(), 'auto-todo-test-'))
  onTestFinished(async () => { await rm(directory, { recursive: true, force: true }) })
  const date = '2026-11-30'
  const board = new HostBoard(directory)
  const draft = emptyBoard(date)
  const taskId = addTask(draft, column, 'Original', date, [], 100)!
  await board.import(JSON.stringify(draft))
  return { board, input: { taskId, date, workspaceId: 'target', text: 'Edited prompt', requestId: randomUUID() } }
}

describe('task execution', () => {
  it('validates input and reserves before creating a session; concurrent tabs do not duplicate it', async () => {
    const { board, input } = await setup()
    expect(() => decodeTaskRunRequest(JSON.stringify({ ...input, text: '  ' }))).toThrow()
    const hasWorkspace = vi.fn(() => true)
    const create = vi.fn(async () => {
      expect(getTaskRun((await board.read()).tasks[0]!, input.date)?.status).toBe('starting')
      return 'new-session'
    })
    const prompt = vi.fn(async () => {
      expect(getTaskRun((await board.read()).tasks[0]!, input.date)?.sessionId).toBe('new-session')
    })
    const sessions = { hasWorkspace, create, prompt }
    await Promise.all([startTaskRun(board, sessions, input), startTaskRun(board, sessions, { ...input, requestId: randomUUID() })])
    expect(create).toHaveBeenCalledExactlyOnceWith('target')
    expect(prompt).toHaveBeenCalledTimes(1)
    expect(prompt.mock.calls[0]).toEqual(['new-session', expect.any(String), 'Edited prompt'])
    expect((await board.read()).tasks[0]!.title).toBe('Original')
    expect(getTaskRun((await board.read()).tasks[0]!, input.date)).toMatchObject({ status: 'submitted', sessionId: 'new-session' })
    expect(getTaskRun((await board.read()).tasks[0]!, '2026-12-01')).toBeUndefined()
  })

  it('retries a definitely rejected prompt in the same session, even when viewing another inbox date', async () => {
    const { board, input } = await setup('optional')
    const create = vi.fn(async () => 'new-session')
    const prompt = vi.fn(async () => {}).mockRejectedValueOnce({ code: 'session/model-unavailable' })
    const sessions = { hasWorkspace: () => true, create, prompt }
    await expect(startTaskRun(board, sessions, input)).resolves.toMatchObject({ status: 'failed', sessionId: 'new-session' })
    await expect(startTaskRun(board, sessions, { ...input, date: '2026-12-01', requestId: randomUUID() }))
      .resolves.toMatchObject({ status: 'submitted', sessionId: 'new-session' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(prompt).toHaveBeenCalledTimes(2)
  })

  it('reserves one client submission and persists its receipt idempotently', async () => {
    const { board, input } = await setup()
    const create = vi.fn(async () => 'new-session')
    const sessions = { hasWorkspace: () => true, create }
    await expect(prepareTaskRun(board, sessions, input)).resolves.toMatchObject({ proceed: true, run: { sessionId: 'new-session', status: 'starting' } })
    await expect(prepareTaskRun(board, sessions, input)).resolves.toMatchObject({ proceed: false })
    await expect(prepareTaskRun(board, sessions, { ...input, requestId: randomUUID() })).resolves.toMatchObject({ proceed: false })
    await expect(finishTaskRun(board, { ...input, status: 'submitted' })).resolves.toMatchObject({ status: 'submitted' })
    await expect(finishTaskRun(board, { ...input, status: 'failed' })).resolves.toMatchObject({ status: 'submitted' })
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('does not retry an uncertain creation', async () => {
    const { board, input } = await setup()
    const create = vi.fn(async () => { throw new Error('lost response') })
    const prompt = vi.fn(async () => {})
    const sessions = { hasWorkspace: () => true, create, prompt }
    await expect(startTaskRun(board, sessions, input)).resolves.toMatchObject({ status: 'uncertain' })
    await expect(startTaskRun(board, sessions, { ...input, requestId: randomUUID() })).resolves.toMatchObject({ status: 'uncertain' })
    expect(create).toHaveBeenCalledTimes(1)
    expect(prompt).not.toHaveBeenCalled()
  })
})
