/** Right-sidebar view of today's required occurrences. */
import { useEffect, useState } from 'react'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { isBoard, isTaskCompleted, boardDate, rowsFor, type Board } from './board-model.ts'
import type { BoardActions } from './board-store.ts'
import type { ExecutionActions } from './execution-actions.ts'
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

/**
 * Show today's required tasks with the board's add and completion controls.
 * @param props - shared board, clock and localized text.
 * @returns the right-sidebar tab body.
 */
export function TodayMust({ useBoard, useActivity, now, actions, tasks: taskActions, execution, t }: InjectFace<TodayMustInjected> & PropsLocale<'autoTodo'>) {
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
    row.kind === 'task' ? [row.task] : row.tasks)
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
              onToggle={() => { actions.setCompleted(task.id, today, !isTaskCompleted(task, today)) }} />
          ))}
        </div>
      </div>
    </section>
  )
}
