/** Board actions shared by the local fixture and the workspace client. */
import { defineStore, type BakedActions, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { boardActions } from "../board-actions.ts"
import { emptyBoard, boardDate, type Board } from './board-model.ts'

type LocalActions = BakedActions<Board, typeof boardActions>
type CreateAction = 'addTask' | 'addSelectionTask'

export function isCreateAction(name: keyof LocalActions): name is CreateAction {
  return name === 'addTask' || name === 'addSelectionTask'
}

/** Both in-memory and workspace actions support the same UI call sites. */
export type BoardActions = {
  [Name in keyof LocalActions]: (...args: Parameters<LocalActions[Name]>) =>
    Name extends CreateAction ? string | null | Promise<string | null> : void | Promise<void>
}

export interface BoardStore extends ObservableSnapshot<Board> {
  actions: BoardActions
}

/** Create a standalone board for components and tests. */
export function createBoardStore() {
  const handle = defineStore({
    init: () => emptyBoard(boardDate(Date.now())),
    actions: boardActions,
  })
  return {
    ...handle,
    create(scopeKey?: string) {
      const instance = handle.create(scopeKey)
      return {
        ...instance,
        actions: {
          ...instance.actions,
          addTask(...args: Parameters<LocalActions['addTask']>): string | null {
            let id: string | null = null
            instance.store.update(draft => { id = boardActions.addTask(draft, ...args) })
            return id
          },
          addSelectionTask(...args: Parameters<LocalActions['addSelectionTask']>): string | null {
            let id: string | null = null
            instance.store.update(draft => { id = boardActions.addSelectionTask(draft, ...args) })
            return id
          },
        },
      }
    },
  }
}

/** Tag fields the settings dialog edits. Re-exported for the page's prop types. */
export type { Tag } from './board-model.ts'
