import { describe, expect, it } from 'vitest'
import { parseTaskSuggestions } from '../src/task-enrichment.ts'
import { boardActions, suggestedTaskPatch, taskEnrichmentContext } from '../src/board-actions.ts'
import { decodeBoard, decodeBoardOperation } from '../src/board-validation.ts'
import { emptyBoard } from '../src/client/board-model.ts'

const start = '2026-11-26'
const task = { title: 'Task', candidates: [{}] }
const workspaces = new Set(['work'])
const valid = { title: task.title, start, priority: 'P2' }

describe('new task suggestions', () => {
  it('enforces required fields, descriptions for renames, and valid dates and candidates', () => {
    const parse = (value: object) => parseTaskSuggestions(JSON.stringify(value), task, workspaces)
    expect(parse({ ...valid, title: 'Plan task', description: 'Plan the task', tagIndexes: [0, 0], workspaceId: 'work' }))
      .toMatchObject({ tagIndexes: [0], workspaceId: 'work' })
    expect(parse(valid)).toEqual({ ...valid, tagIndexes: [] })
    for (const item of [
      { ...valid, title: 'Changed' }, { ...valid, start: undefined }, { ...valid, priority: undefined },
      { ...valid, due: '2026-11-25' }, { ...valid, start: '2026-02-30' },
      { ...valid, tagIndexes: [1] }, { ...valid, workspaceId: 'other' },
    ]) expect(() => parse(item)).toThrow()
  })

  it('preserves explicit metadata and rejects stale writes', () => {
    const board = emptyBoard(start)
    const id = boardActions.addTask(board, 'must', task.title, start, [], 1)!
    const context = taskEnrichmentContext(board, id)!
    const result = { ...valid, priority: 'P2' as const, workspaceId: 'work' }
    expect(suggestedTaskPatch(context, result, { start, workspaceId: null, priority: 'P1', tagIds: [] })).toEqual({})
    boardActions.updateTask(board, id, { workspaceId: 'other' })
    boardActions.enrichTask(board, id, suggestedTaskPatch(context, result), context.fingerprint)
    expect(board.tasks[0]).toMatchObject({ priority: 'P3', workspaceId: 'other' })
  })

  it('round-trips workspace assignments and rejects unknown workspaces at host ingress', () => {
    const board = emptyBoard(start)
    const id = boardActions.addTask(board, 'must', task.title, start, [], 1)!
    const edit = (workspaceId: string | null) => decodeBoardOperation(JSON.stringify({ name: 'updateTask', args: [id, { workspaceId }] }), id => workspaces.has(id))
    expect(decodeBoard(board).tasks[0]?.workspaceId).toBeUndefined()
    expect(() => edit('other')).toThrow()
    edit('work')(board)
    expect(decodeBoard(board).tasks[0]?.workspaceId).toBe('work')
    edit(null)(board)
    expect(decodeBoard(board).tasks[0]?.workspaceId).toBeNull()
  })
})
