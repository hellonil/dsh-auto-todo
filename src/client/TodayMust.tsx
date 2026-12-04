/** Right-sidebar view of today's required occurrences. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { isBoard, isTaskCompleted, boardDate, rowsFor, type Board } from './board-model.ts'
import type { BoardActions } from './board-store.ts'
import type { ExecutionActions, ExecutionWorkspace } from './execution-actions.ts'
import type { TaskActions, TaskActivity } from './task-actions.ts'
import { TaskInput, TaskRow } from './TaskControls.tsx'

/**
 * Label the tab with the daily task icon.
 * @param props - localized copy.
 * @returns the tab title.
 */
export function TodayMustTitle({ t }: PropsLocale<'autoTodo'>) {
  return <><IconChecklistOutlineRegular size={16} className="dsh-auto-todo-sidebarIcon" />{t('panel')}</>
}

/** Shared board subscription and task actions for the sidebar. */
export interface TodayMustInjected {
  now: () => number
  actions: Pick<BoardActions, 'setCompleted'>
  tasks: Pick<TaskActions, 'addTask'>
  execution?: ExecutionActions | undefined
  hooks: { board: HostObservable<Board>; activity: HostObservable<TaskActivity> }
}

const emptyWorkspaces = {
  getSnapshot: (): readonly ExecutionWorkspace[] | undefined => undefined,
  subscribe: () => () => {},
}

type TodayMustProps = InjectFace<TodayMustInjected> & PropsLocale<'autoTodo'> & { sessionId?: string | undefined }

/**
 * Show today's required tasks with the board's add and completion controls.
 * @param props - shared board, clock and localized text.
 * @returns the right-sidebar tab body.
 */
export function TodayMust({ useBoard, useActivity, now, actions, tasks: taskActions, execution, sessionId, t }: TodayMustProps) {
  const workspaceList = execution?.list ?? emptyWorkspaces
  const workspaces = useSyncExternalStore(workspaceList.subscribe, workspaceList.getSnapshot)
  const currentWorkspace = sessionId === undefined ? undefined : workspaces?.find(item => item.sessionIds?.includes(sessionId))
  const defaultWorkspace = workspaces?.find(item => item.title === 'default-workspace')
  const board = useBoard(state => state)
  const activity = useActivity(state => state)
  const [today, setToday] = useState(() => boardDate(now()))
  const [draft, setDraft] = useState('')
  useEffect(() => {
    const update = () => { setToday(boardDate(now())) }
    const timer = window.setInterval(update, 30_000)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [now])
  if (!isBoard(board)) return null
  const tasks = rowsFor(board, 'must', today, []).flatMap(row =>
    row.kind === 'task' ? [row.task] : row.tasks).filter(task =>
    task.workspaceId == null || task.workspaceId === defaultWorkspace?.workspaceId || task.workspaceId === currentWorkspace?.workspaceId)
  return (
    <section className="dsh-auto-todo-sidebar" aria-label={t('sidebar.today')}>
      <div className="dsh-auto-todo-column">
        <TaskInput label={t('add.must')} value={draft} onChange={setDraft}
          onSubmit={(title) => {
            if (title.trim() === '') return
            const timestamp = now()
            const date = boardDate(timestamp)
            taskActions.addTask('must', title, date, [], timestamp)
            setToday(date)
            setDraft('')
          }} />
        <div className="dsh-auto-todo-list">
          {tasks.length === 0 && <p className="dsh-auto-todo-empty">{t('sidebar.empty')}</p>}
          {tasks.map(task => (
            <TaskRow key={task.id} task={task} tags={board.tags} date={today} t={t} activity={activity[task.id]} execution={execution}
              workspaceLabel={task.workspaceId == null || task.workspaceId === defaultWorkspace?.workspaceId
                ? t('edit.defaultWorkspace') : currentWorkspace?.title || currentWorkspace?.path || t('edit.missingWorkspace')}
              onToggle={() => { actions.setCompleted(task.id, today, !isTaskCompleted(task, today)) }} />
          ))}
        </div>
      </div>
    </section>
  )
}
