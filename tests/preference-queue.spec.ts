import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boardActions } from '../src/board-actions.ts'
import { emptyBoard } from '../src/client/board-model.ts'
import { captureCorrection, PreferenceQueue, serializeCorrectionBatch, type Correction } from '../src/preference-queue.ts'

const day = '2026-11-26'
const tomorrow = '2026-11-27'
const windowMs = 300_000

function setup(column: 'must' | 'optional' = 'must') {
  const before = emptyBoard(day)
  const taskId = boardActions.addTask(before, column, 'Draft', day, [], 1)!
  return { before, after: structuredClone(before), taskId }
}

function correction(taskId: string): Correction {
  return { taskId, changes: [{ field: 'title', before: 'Draft', after: 'Write draft' }] }
}

function processor() {
  return vi.fn(async (_batch: readonly Correction[], _signal: AbortSignal) => {})
}

describe('captureCorrection', () => {
  it('reports only requested, actually saved editor fields', () => {
    const { before, after, taskId } = setup()
    const patch = { title: '  Write draft ', start: tomorrow, due: tomorrow, priority: 'P1' as const, workspaceId: 'workspace-secret', time: '09:00' }
    boardActions.updateTask(after, taskId, patch)
    expect(captureCorrection(before, after, 'updateTask', [taskId, patch])).toEqual({ taskId, context: { column: 'must', start: tomorrow }, changes: [
      { field: 'title', before: 'Draft', after: 'Write draft' },
      { field: 'start', before: day, after: tomorrow },
      { field: 'due', before: null, after: tomorrow },
      { field: 'priority', before: 'P3', after: 'P1' },
      { field: 'workspace', before: null, after: 'workspace-secret' },
    ] })
    for (const rejected of [{ title: ' ' }, { workspaceId: null }, { due: '2026-11-25' }, { time: '09:00' }]) {
      const unchanged = structuredClone(before)
      boardActions.updateTask(unchanged, taskId, rejected)
      expect(captureCorrection(before, unchanged, 'updateTask', [taskId, rejected])).toBeUndefined()
    }
    for (const operation of ['addTask', 'enrichTask', 'addTaskTags', 'deleteTag', 'applyDrop', 'syncDay', 'reset']) {
      expect(captureCorrection(before, after, operation, [taskId, patch])).toBeUndefined()
    }
    expect(captureCorrection(before, after, 'updateTask', ['missing', patch])).toBeUndefined()
  })

  it('captures note additions, edits and removals without note IDs', () => {
    const { before, after, taskId } = setup()
    boardActions.addNote(after, taskId, 'Original note')
    const noteId = after.tasks[0]!.notes[0]!.id
    expect(captureCorrection(before, after, 'addNote', [taskId, 'Original note'])).toEqual({
      taskId, context: { title: 'Draft', column: 'must', start: day },
      changes: [{ field: 'description', before: [], after: ['Original note'] }],
    })
    const edited = structuredClone(after)
    boardActions.updateNote(edited, taskId, noteId, 'Edited note')
    expect(captureCorrection(after, edited, 'updateNote', [taskId, noteId, 'Edited note'])?.changes).toEqual([
      { field: 'description', before: ['Original note'], after: ['Edited note'] },
    ])
    const deleted = structuredClone(edited)
    boardActions.deleteNote(deleted, taskId, noteId)
    expect(captureCorrection(edited, deleted, 'deleteNote', [taskId, noteId])?.changes).toEqual([
      { field: 'description', before: ['Edited note'], after: [] },
    ])
  })

  it('compares tag sets and projects names', () => {
    const { before, taskId } = setup()
    boardActions.saveTag(before, 'First', '#111111', '')
    boardActions.saveTag(before, 'Second', '#222222', '')
    const [first, second] = before.tags
    const after = structuredClone(before)
    boardActions.toggleTaskTag(after, taskId, first!.id)
    expect(captureCorrection(before, after, 'toggleTaskTag', [taskId, first!.id])?.changes).toEqual([
      { field: 'tags', before: [], after: ['First'] },
    ])
    expect(captureCorrection(after, before, 'toggleTaskTag', [taskId, first!.id])?.changes).toEqual([
      { field: 'tags', before: ['First'], after: [] },
    ])
    boardActions.updateTask(after, taskId, { tagIds: [first!.id, second!.id] })
    const reordered = structuredClone(after)
    const patch = { tagIds: [second!.id, first!.id] }
    boardActions.updateTask(reordered, taskId, patch)
    expect(captureCorrection(after, reordered, 'updateTask', [taskId, patch])).toBeUndefined()
  })

  it('compares must-do completion by occurrence and inbox completion globally, including undo', () => {
    const must = setup()
    boardActions.setCompleted(must.after, must.taskId, day, true)
    expect(captureCorrection(must.before, must.after, 'setCompleted', [must.taskId, day, true])?.changes).toEqual([
      { field: 'completed', before: false, after: true, date: day },
    ])
    expect(captureCorrection(must.before, must.after, 'setCompleted', [must.taskId, tomorrow, true])).toBeUndefined()
    const inbox = setup('optional')
    boardActions.setCompleted(inbox.after, inbox.taskId, day, true)
    expect(captureCorrection(inbox.before, inbox.after, 'setCompleted', [inbox.taskId, day, true])?.changes).toEqual([
      { field: 'completed', before: false, after: true },
    ])
    const undone = structuredClone(inbox.after)
    boardActions.setCompleted(undone, inbox.taskId, tomorrow, false)
    expect(captureCorrection(inbox.after, undone, 'setCompleted', [inbox.taskId, tomorrow, false])?.changes).toEqual([
      { field: 'completed', before: true, after: false },
    ])
  })
})

describe('serializeCorrectionBatch', () => {
  it('groups by temporary aliases without task or workspace IDs', () => {
    const secret = 'secret-task-id'
    const change: Correction = { taskId: secret, changes: [{ field: 'workspace', before: 'secret-workspace-id', after: 'other-workspace-id' }] }
    const result = serializeCorrectionBatch([correction(secret), change, correction('new-secret-id')], id => id === 'other-workspace-id' ? 'Research' : undefined)
    expect(result).not.toMatch(/secret|other-workspace-id/)
    expect(JSON.parse(result)).toEqual([
      { task: 'task-1', changes: correction(secret).changes },
      { task: 'task-1', changes: [{ field: 'workspace', before: 'workspace-1', after: 'Research' }] },
      { task: 'task-2', changes: correction('new-secret-id').changes },
    ])
  })

  it('reduces text to keep all events in order, rejecting a batch that still cannot fit', () => {
    const text = String.fromCharCode(92).repeat(50_000)
    function batch(length: number): Correction[] {
      return Array.from({ length }, (_, index) => ({
        taskId: 'internal-' + index,
        changes: [{ field: 'description', before: [text], after: [text] }],
      }))
    }
    const result = serializeCorrectionBatch(batch(50))
    expect(result.length).toBeLessThanOrEqual(16_000)
    const parsed = JSON.parse(result) as { task: string; changes: Array<{ before: string[] }> }[]
    expect(parsed).toHaveLength(50)
    expect(parsed[0]?.changes[0]?.before[0]?.length).toBeLessThan(500)
    expect(parsed.map(entry => entry.task)).toEqual(parsed.map((_, index) => 'task-' + (index + 1)))
    expect(() => serializeCorrectionBatch(batch(150))).toThrow('exceeds prompt size limit')
  })
})

describe('PreferenceQueue', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] }) })
  afterEach(() => { vi.useRealTimers() })

  it('closes five minutes from the first event, not the most recent one', async () => {
    const process = processor()
    const queue = new PreferenceQueue(process)
    queue.enqueue(correction('one'))
    await vi.advanceTimersByTimeAsync(windowMs - 1)
    queue.enqueue(correction('two'))
    expect(process).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(process).toHaveBeenCalledTimes(1)
    expect(process).toHaveBeenCalledWith([correction('one'), correction('two')], expect.any(AbortSignal))
    queue.dispose()
  })

  it('seals an elapsed window on enqueue when the timer callback has not run', async () => {
    let now = 0
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      const process = processor()
      const queue = new PreferenceQueue(process)
      queue.enqueue(correction('one'))
      now = windowMs
      queue.enqueue(correction('two'))
      expect(process).toHaveBeenCalledTimes(1)
      expect(process).toHaveBeenCalledWith([correction('one')], expect.any(AbortSignal))
      now = windowMs * 2
      await vi.advanceTimersByTimeAsync(windowMs)
      expect(process).toHaveBeenCalledTimes(2)
      expect(process).toHaveBeenLastCalledWith([correction('two')], expect.any(AbortSignal))
      queue.dispose()
    } finally {
      clock.mockRestore()
    }
  })

  it('collects later windows while processing and drains serially FIFO after failure', async () => {
    const first = Promise.withResolvers<void>()
    const process = processor().mockImplementationOnce(() => first.promise)
    const onError = vi.fn(() => { throw new Error('diagnostics failed') })
    const queue = new PreferenceQueue(process, onError)
    for (const id of ['one', 'two', 'three']) {
      queue.enqueue(correction(id))
      await vi.advanceTimersByTimeAsync(windowMs)
    }
    expect(process).toHaveBeenCalledTimes(1)
    first.reject(new Error('learning failed'))
    await vi.advanceTimersByTimeAsync(1)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(process.mock.calls.map(([batch]) => batch)).toEqual(['one', 'two', 'three'].map(id => [correction(id)]))
    queue.dispose()
  })

  it('clears pending work, aborts active work and starts a fresh window after re-enable', async () => {
    const process = processor().mockImplementationOnce(async (_batch, signal) => {
      await new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    })
    const onError = vi.fn()
    const queue = new PreferenceQueue(process, onError)
    queue.enqueue(correction('active'))
    await vi.advanceTimersByTimeAsync(windowMs)
    queue.enqueue(correction('ready'))
    await vi.advanceTimersByTimeAsync(windowMs)
    queue.enqueue(correction('gathering'))
    queue.setEnabled(false)
    queue.enqueue(correction('disabled'))
    queue.setEnabled(true)
    queue.enqueue(correction('fresh'))
    await vi.advanceTimersByTimeAsync(windowMs - 1)
    expect(process).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(process.mock.calls.map(([batch]) => batch)).toEqual([[correction('active')], [correction('fresh')]])
    expect(onError).not.toHaveBeenCalled()
    queue.enqueue(correction('discarded'))
    queue.dispose()
    queue.setEnabled(true)
    queue.enqueue(correction('also discarded'))
    await vi.advanceTimersByTimeAsync(windowMs)
    expect(process).toHaveBeenCalledTimes(2)
  })
})
