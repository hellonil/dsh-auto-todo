import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { hostModule } from './host-dependencies.ts'
import { z } from 'zod'
import { decodeBoard } from './board-validation.ts'
import type { Board } from './client/board-model.ts'

const { withFileLock, writeFileAtomic } = await hostModule<typeof import('@deepseek-ai/dsh-atomic-write')>('@deepseek-ai/dsh-atomic-write')

export type CreateRequests = Record<string, { taskId: string; fingerprint: string }>

interface SavedBoard {
  revision: number
  board: Board
  imported: string
  requests: CreateRequests
}

const metadata = z.object({
  revision: z.number().int().positive(),
  imported: z.string(),
  requests: z.record(z.string(), z.object({ taskId: z.string(), fingerprint: z.string() })),
  board: z.unknown(),
})

export const IMPORT_REQUIRED = 'Open Daily tasks in the desktop app to import the existing board first.'

function snapshot(saved: SavedBoard) {
  return { revision: saved.revision, board: saved.board }
}

/** One durable board per profile. Every writer loads the latest document under the same lock. */
export class HostBoard {
  readonly file: string

  constructor(profileDirectory: string) {
    this.file = join(profileDirectory, 'data', 'auto-todo', 'board.json')
  }

  private async load(): Promise<SavedBoard | null> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
    const parsed = metadata.parse(JSON.parse(text))
    return { ...parsed, board: decodeBoard(parsed.board),
      requests: Object.assign(Object.create(null) as CreateRequests, parsed.requests) }
  }

  private write(saved: SavedBoard): Promise<void> {
    return writeFileAtomic(this.file, JSON.stringify(saved), { mode: 0o600, dirMode: 0o700 })
  }

  async getSnapshot(known: number) {
    const saved = await this.load()
    if (saved === null) return null
    return saved.revision === known ? { revision: saved.revision } : snapshot(saved)
  }

  async read(): Promise<Board> {
    const saved = await this.load()
    if (saved === null) throw new Error(IMPORT_REQUIRED)
    return saved.board
  }

  async import(value: string) {
    const board = decodeBoard(JSON.parse(value))
    for (const task of board.tasks) {
      delete task.revision
      delete task.runs
    }
    const imported = createHash('sha256').update(JSON.stringify(board)).digest('hex')
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    return await withFileLock(this.file, async () => {
      const current = await this.load()
      if (current !== null) {
        return { ...snapshot(current), ...(current.imported !== imported ? { migrationConflict: true as const } : {}) }
      }
      const saved: SavedBoard = { revision: 1, board, imported, requests: {} }
      await this.write(saved)
      return snapshot(saved)
    })
  }

  async apply<T>(operation: (draft: Board, requests: CreateRequests) => T,
    committed?: (previous: Board, current: Board, revision: number) => void,
  ) {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    return await withFileLock(this.file, async () => {
      const saved = await this.load()
      if (saved === null) throw new Error(IMPORT_REQUIRED)
      const board = structuredClone(saved.board)
      const requests = Object.assign(Object.create(null) as CreateRequests, saved.requests)
      const result = operation(board, requests)
      // Preserve the ID counter even when the UI resets the board.
      board.seq = Math.max(board.seq, saved.board.seq)
      const previous = new Map(saved.board.tasks.map(task => [task.id, task]))
      const revision = saved.revision + 1
      for (const task of board.tasks) {
        if (JSON.stringify(task) !== JSON.stringify(previous.get(task.id))) task.revision = revision
      }
      const changed = JSON.stringify(board) !== JSON.stringify(saved.board) || JSON.stringify(requests) !== JSON.stringify(saved.requests)
      if (!changed) return { ...snapshot(saved), result }
      decodeBoard(board)
      const next = { revision, board, imported: saved.imported, requests }
      await this.write(next)
      committed?.(saved.board, board, revision)
      return { ...snapshot(next), result }
    })
  }

  async mutate<T>(operation: (draft: Board, requests: CreateRequests) => T): Promise<T> {
    return (await this.apply(operation)).result
  }
}
