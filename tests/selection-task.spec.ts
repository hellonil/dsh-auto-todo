import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { decodeBoardOperation } from '../src/board-validation.ts'
import { emptyBoard } from '../src/client/board-model.ts'
import { createTaskActions } from '../src/client/task-actions.ts'
import { createWorkspaceBoard } from '../src/client/workspace-board.ts'
import { HostBoard } from '../src/host-board.ts'
import type { TaskSuggestions } from '../src/types.ts'

const viewedDate = '2026-12-01'
const now = Date.parse('2026-12-03T16:00:00Z')
const today = '2026-12-04'
const suggestion: TaskSuggestions = {
  title: '模型改写', start: '2026-12-06', due: '2026-12-08', priority: 'P1',
  workspaceId: 'other', description: '补全说明', tagIndexes: [0],
}

async function setup() {
  const directory = await mkdtemp(join(tmpdir(), 'auto-todo-selection-'))
  const host = new HostBoard(directory)
  const seed = emptyBoard(viewedDate)
  seed.tags.push({ id: 'tag', name: 'Tag', color: 'blue', description: '', pinned: false })
  const boardApply = vi.fn(async (operation: string) => JSON.stringify(await host.apply(
    decodeBoardOperation(operation, id => id === 'current' || id === 'other'),
  )))
  const boardImport = vi.fn(async (snapshot: string) => JSON.stringify(await host.import(snapshot)))
  const workspace = createWorkspaceBoard({
    boardSnapshot: async revision => JSON.stringify(await host.getSnapshot(revision)),
    boardImport,
    boardApply,
  }, () => JSON.stringify(seed))
  const enrich = vi.fn<() => Promise<TaskSuggestions>>().mockResolvedValue(suggestion)
  const tasks = createTaskActions(workspace.store, { classify: vi.fn(), enrich }, workspace.ensureReady)
  onTestFinished(async () => {
    tasks.dispose()
    workspace.dispose()
    await rm(directory, { recursive: true, force: true })
  })
  return { host, workspace, tasks, boardImport, boardApply, enrich }
}

it('persists the confirmed title, creation day, must column and workspace before model completion', async () => {
  const { host, tasks, boardImport, enrich } = await setup()
  let resolveModel!: (value: TaskSuggestions) => void
  enrich.mockReturnValueOnce(new Promise(resolve => { resolveModel = resolve }))
  const id = await tasks.addSelectionTask('确认的标题', 'current', now)
  expect(boardImport).toHaveBeenCalledOnce()
  const created = await host.read()
  expect(created.viewedDate).toBe(viewedDate)
  expect(created.tasks).toMatchObject([{ id, title: '确认的标题', start: today, column: 'must', workspaceId: 'current', notes: [] }])
  resolveModel(suggestion)
  await vi.waitFor(async () => {
    expect((await host.read()).tasks).toMatchObject([{
      id, title: '确认的标题', start: today, column: 'must', workspaceId: 'current',
      due: suggestion.due, priority: 'P1', notes: [{ text: '补全说明' }], tagIds: ['tag'],
    }])
  })
})

it('uses the default workspace when none was supplied and protects it from suggestions', async () => {
  const { host, tasks } = await setup()
  const id = await tasks.addSelectionTask('默认工作区', undefined, now)
  await vi.waitFor(async () => {
    expect((await host.read()).tasks).toMatchObject([{ id, workspaceId: null, priority: 'P1' }])
  })
})

it('rejects blank titles, unknown workspaces and failed storage writes without starting enrichment', async () => {
  const { host, workspace, tasks, boardImport, boardApply, enrich } = await setup()
  await expect(tasks.addSelectionTask('  ', 'current', now)).rejects.toThrow('Enter a task title')
  expect(boardImport).not.toHaveBeenCalled()
  await expect(tasks.addSelectionTask('无效工作区', 'missing', now)).rejects.toThrow('Unknown task workspace')
  boardApply.mockRejectedValueOnce(new Error('disk offline'))
  await expect(tasks.addSelectionTask('没有保存', 'current', now)).rejects.toThrow('disk offline')
  expect(workspace.status.getSnapshot().saveFailed).toBe(true)
  expect((await host.read()).tasks).toEqual([])
  expect(enrich).not.toHaveBeenCalled()
})

it('surfaces import failure without applying a write or running the model', async () => {
  const { tasks, boardImport, boardApply, enrich } = await setup()
  boardImport.mockRejectedValueOnce(new Error('import failed'))
  await expect(tasks.addSelectionTask('没有保存', 'current', now)).rejects.toThrow('board is unavailable')
  expect(boardApply).not.toHaveBeenCalled()
  expect(enrich).not.toHaveBeenCalled()
})

it('keeps the committed task when the optional model fails', async () => {
  const { host, tasks, enrich } = await setup()
  enrich.mockRejectedValueOnce(new Error('model offline'))
  const id = await tasks.addSelectionTask('保留任务', 'current', now)
  await vi.waitFor(() => expect(tasks.activity.getSnapshot()[id]).toBe('classifyFailed'))
  expect((await host.read()).tasks).toMatchObject([{ id, title: '保留任务', workspaceId: 'current' }])
})

it('does not apply a model patch after the user edits the new task', async () => {
  const { host, workspace, tasks, enrich } = await setup()
  let resolveModel!: (value: TaskSuggestions) => void
  enrich.mockReturnValueOnce(new Promise(resolve => { resolveModel = resolve }))
  const id = await tasks.addSelectionTask('原始标题', 'current', now)
  await workspace.store.actions.updateTask(id, { title: '编辑后的标题', workspaceId: 'other' })
  resolveModel(suggestion)
  await vi.waitFor(() => expect(tasks.activity.getSnapshot()[id]).toBeUndefined())
  expect((await host.read()).tasks).toMatchObject([{
    id, title: '编辑后的标题', workspaceId: 'other', due: null, priority: 'P3', notes: [],
  }])
})
