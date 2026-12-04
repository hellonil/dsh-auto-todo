import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { HostBoard } from '../src/host-board.ts'
import { decodeBoardCommand } from '../src/board-validation.ts'
import { addTask, emptyBoard } from '../src/client/board-model.ts'
import { captureCorrection } from '../src/preference-queue.ts'

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'auto-todo-preference-test-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  const board = new HostBoard(directory)
  const day = '2026-12-04'
  const draft = emptyBoard(day)
  const id = addTask(draft, 'optional', 'Original', day, [], 100)!
  await board.import(JSON.stringify(draft))
  return { board, id }
}

it('observes actual corrections in durable order under concurrent saves', async () => {
  const { board, id } = await setup()
  const observed = vi.fn()
  function update(title: string, priority: string) {
    const command = decodeBoardCommand(JSON.stringify({ name: 'updateTask', args: [id, { title, priority }] }))
    return board.apply(command.apply, (before, after, revision) => {
      const correction = captureCorrection(before, after, command.name, command.args)
      if (correction) observed(revision, correction.changes)
    })
  }
  const saves = await Promise.all([update('First', 'P2'), update('Second', 'P1')])
  const ordered = saves.toSorted((first, second) => first.revision - second.revision)
  expect(observed.mock.calls.map(([revision]) => revision)).toEqual([2, 3])
  expect(observed).toHaveBeenNthCalledWith(1, 2, [
    { field: 'title', before: 'Original', after: ordered[0]!.board.tasks[0]!.title },
    { field: 'priority', before: 'P3', after: ordered[0]!.board.tasks[0]!.priority },
  ])
  expect(observed).toHaveBeenNthCalledWith(2, 3, [
    { field: 'title', before: ordered[0]!.board.tasks[0]!.title, after: ordered[1]!.board.tasks[0]!.title },
    { field: 'priority', before: ordered[0]!.board.tasks[0]!.priority, after: ordered[1]!.board.tasks[0]!.priority },
  ])
})

it('does not observe an unsuccessful write or an unchanged save', async () => {
  const { board, id } = await setup()
  const observed = vi.fn()
  const storage = vi.spyOn(board as unknown as { write: () => Promise<void> }, 'write')
    .mockRejectedValueOnce(new Error('Disk write failed'))
  const command = decodeBoardCommand(JSON.stringify({ name: 'updateTask', args: [id, { title: 'Edited' }] }))
  await expect(board.apply(command.apply, observed)).rejects.toThrow('Disk write failed')
  expect(observed).not.toHaveBeenCalled()
  expect((await board.read()).tasks[0]?.title).toBe('Original')
  storage.mockRestore()
  await board.apply(() => undefined, observed)
  expect(observed).not.toHaveBeenCalled()
})
