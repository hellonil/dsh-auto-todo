/** Gate the task controls on an available workspace board. */
import { useEffect } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { AutoTodoPage, type AutoTodoInjected } from './AutoTodoPage.tsx'
import { TodayMust, type TodayMustInjected } from './TodayMust.tsx'
import type { WorkspaceBoard } from './workspace-board.ts'

export interface WorkspaceSyncInjected {
  activate: () => () => void
  retrySync: WorkspaceBoard['retry']
  hooks: { syncState: WorkspaceBoard['status'] }
}

type SyncProps = InjectFace<WorkspaceSyncInjected> & PropsLocale<'autoTodo'>

function BoardStatus({ state, retry, t, main }: {
  state: ReturnType<WorkspaceBoard['status']['getSnapshot']>
  retry: WorkspaceBoard['retry']
  t: SyncProps['t']
  main: boolean
}) {
  const error = state.saveFailed ? 'board.syncSaveFailed'
    : state.load === 'loadFailed' ? 'board.syncLoadFailed'
    : main && state.migrationFailed ? 'board.syncImportFailed' : undefined
  const notice = state.migrationConflict ? 'board.syncConflict'
    : !state.hasBoard && state.load === 'needsImport' && !main ? 'board.syncOpenPanel'
    : !state.hasBoard && error === undefined ? 'board.syncLoading' : undefined
  if (notice === undefined && error === undefined) return null
  return <div className={main ? 'dsh-auto-todo-page' : 'dsh-auto-todo-sidebar'}
    style={{ minHeight: 0, padding: '8px 12px', gap: 6 }}>
    {error !== undefined && <div role="alert">
      <span>{t(error)}</span>{' '}
      <Button size="sm" onClick={() => { void retry() }}>{t('board.syncRetry')}</Button>
    </div>}
    {notice !== undefined && <div role="status">{t(notice)}</div>}
  </div>
}

export function WorkspaceMain({ activate, retrySync, useSyncState, ...props }:
InjectFace<AutoTodoInjected & WorkspaceSyncInjected> & PropsLocale<'autoTodo'>) {
  useEffect(activate, [activate])
  const state = useSyncState(value => value)
  return <>
    <BoardStatus state={state} retry={retrySync} t={props.t} main />
    {state.hasBoard && <AutoTodoPage {...props} />}
  </>
}

export function WorkspaceSidebar({ activate, retrySync, useSyncState, ...props }:
InjectFace<TodayMustInjected & WorkspaceSyncInjected> & PropsLocale<'autoTodo'>) {
  useEffect(activate, [activate])
  const state = useSyncState(value => value)
  return <>
    <BoardStatus state={state} retry={retrySync} t={props.t} main={false} />
    {state.hasBoard && <TodayMust {...props} />}
  </>
}
