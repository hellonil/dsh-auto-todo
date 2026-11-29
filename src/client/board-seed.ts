import { boardDate, emptyBoard, isBoard } from './board-model.ts'

/** Storage key shared with the legacy browser board. */
export const BOARD_STORAGE_KEY = 'dsh.auto-todo.board'

/** Capture the browser board before either panel starts loading workspace state. */
export function captureBoardImport(): (initialize: boolean) => string | null {
  const readLegacy = () => typeof localStorage === 'undefined' ? null : localStorage.getItem(BOARD_STORAGE_KEY)
  let legacy: string | null | undefined
  try {
    legacy = readLegacy()
  } catch {
    // Surface storage access failures during import, where the user can retry.
  }
  return (initialize) => {
    if (legacy === undefined) legacy = readLegacy()
    if (legacy === null) return initialize ? JSON.stringify(emptyBoard(boardDate())) : null
    if (!isBoard(JSON.parse(legacy))) throw new Error('Invalid legacy auto-todo board')
    return legacy
  }
}
