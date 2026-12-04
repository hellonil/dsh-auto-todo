/** Input and row presentation shared by the board and today's sidebar list. */
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { AI_NOTE, isTaskCompleted, taskPriority, timeSpans, type Tag, type Task } from './board-model.ts'
import type { Translate } from './AutoTodoPage.tsx'
import type { ExecutionActions, ExecutionStatus } from './execution-actions.ts'
import { TaskExecution } from './TaskExecution.tsx'
import type { ActivityState } from './task-actions.ts'

/** Named tag swatches accepted by the editor. */
export const TAG_COLORS = ['white', 'orange', 'amber', 'green', 'cyan', 'blue', 'violet', 'pink', 'red'] as const

const LIGHT_HEX = new Set(['#ffffff', '#fa6710', '#f79410', '#14c370', '#15b8a4'])

/** Resolve the foreground and background of a board tag. */
export function tagPaint(color: string): { className: string; style?: { background: string; color: string } } {
  if (color.startsWith('#')) {
    const ink = LIGHT_HEX.has(color.toLowerCase()) ? '#141414' : '#ffffff'
    return { className: '', style: { background: color, color: ink } }
  }
  if (!(TAG_COLORS as readonly string[]).includes(color)) return { className: '' }
  return { className: `dsh-auto-todo-swatch-${color}` }
}

/** Submit Enter outside an IME composition or Shift+Enter. */
export function submitEnter(event: ReactKeyboardEvent, submit: () => void): void {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
  event.preventDefault()
  submit()
}

/** Render the add field shared by a task column and its sidebar view. */
export function TaskInput({ label, value, onChange, onSubmit }: {
  label: string
  value: string
  onChange: (value: string) => void
  onSubmit: (value: string) => void
}) {
  return <input aria-label={label} placeholder={label} value={value}
    onChange={(event) => { onChange(event.target.value) }}
    onKeyDown={(event) => { submitEnter(event, () => { onSubmit(value) }) }} />
}

function Title({ task, done }: { task: Task; done: boolean }) {
  if (done) return <span className="dsh-auto-todo-doneTitle">{task.title}</span>
  return <span>{timeSpans(task.title).map((span, index) => <span key={`${index}-${span.text}`} className={span.time ? 'dsh-auto-todo-time' : undefined}>{span.text}</span>)}</span>
}

export function TaskRunIndicator({ status, launchFailed, t, showLabel }: {
  status?: ExecutionStatus | undefined; launchFailed?: boolean; t: Translate; showLabel?: boolean
}) {
  const state = status ?? 'idle'
  const tone = state === 'succeeded' ? 'finished' : state
  const label = launchFailed ? t('run.failed') : t(`run.${state === 'failed' ? 'sessionFailed' : state}`)
  const symbol = tone === 'waiting' ? '!' : tone === 'finished' ? '−' : tone === 'failed' ? '×' : undefined
  const dot = <span className="dsh-auto-todo-taskState" data-tone={tone}
    aria-hidden={showLabel ? true : undefined} role={!showLabel && status !== undefined ? 'status' : undefined}
    title={showLabel ? undefined : label}>
    {symbol && <span aria-hidden="true">{symbol}</span>}
    {!showLabel && <span className="dsh-auto-todo-stateLabel">{label}</span>}
  </span>
  if (!showLabel) return dot
  return <span role="status" className="dsh-auto-todo-pill dsh-auto-todo-drawerState">{dot}{label}</span>
}

/** Render a task occurrence and the controls available in its view. */
export function TaskRow(props: {
  task: Task
  date: string
  tags: Tag[]
  t: Translate
  execution?: ExecutionActions | undefined
  activity?: ActivityState | undefined
  workspaceLabel?: string
  selected?: boolean
  copied?: boolean
  collapsed?: boolean
  paired?: string | undefined
  child?: boolean
  onPointerDown?: (event: ReactPointerEvent) => void
  onMenu?: (event: ReactMouseEvent) => void
  onOpen?: () => void
  onToggle: () => void
  onCopy?: () => void
}) {
  const { task, date, t, execution } = props
  const done = isTaskCompleted(task, date)
  const priority = taskPriority(task)
  const blocked = !done && Boolean(task.details?.blockedReason?.trim())
  const tags = props.tags.filter(tag => task.tagIds.includes(tag.id))
  const boardRow = props.onOpen !== undefined
  const recurrence = task.recurrence === 'none' ? null : t(task.recurrence === 'daily' ? 'recurrence.daily' : 'recurrence.weekday')
  const priorityLabel = <span className="dsh-auto-todo-pill dsh-auto-todo-priority" data-priority={priority} aria-label={`${t('edit.priority')}: ${priority}`}>{priority}</span>
  const labelChips = tags.map(tag => {
    const paint = tagPaint(tag.color)
    return <span key={tag.id} className={`dsh-auto-todo-pill dsh-auto-todo-taskTag ${paint.className}`} style={paint.style}>{tag.name}</span>
  })

  function render(status?: ExecutionStatus, runButton?: ReactNode, runDetails?: ReactNode, failed = false) {
    const activity = props.activity
    const indicator = (boardRow || props.workspaceLabel !== undefined || status !== undefined) &&
      <TaskRunIndicator status={status} launchFailed={failed} t={t} />
    return (
      <div className={`dsh-auto-todo-row ${props.collapsed ? 'dsh-auto-todo-collapsed' : ''} ${props.paired !== undefined ? 'dsh-auto-todo-pair' : ''}`} data-row data-kind="task" data-id={task.id}
        data-task-summary={boardRow ? 'true' : undefined} data-selected={props.selected ? 'true' : undefined}
        data-draggable={props.onPointerDown !== undefined ? 'true' : undefined} data-column={task.column} data-child={props.child ? 'true' : undefined} data-group={task.groupId ?? undefined}
        onPointerDown={props.onPointerDown} onContextMenu={props.onMenu}>
        <button type="button" role="checkbox" aria-label={task.title} aria-checked={done} data-no-drag className="dsh-auto-todo-box" onClick={props.onToggle}>
          <span className="dsh-auto-todo-boxMark" aria-hidden="true">
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M1.5 8.4 3.5 6.4 6.2 9.1 12.4 2.9 14.5 5 6.2 13.3Z" />
            </svg>
          </span>
        </button>
        <div className="dsh-auto-todo-taskText">
          <div className="dsh-auto-todo-taskPrimary">
            {props.onOpen === undefined ? <Title task={task} done={done} /> : (
              <button type="button" className="dsh-auto-todo-taskTitle" aria-haspopup="dialog" aria-expanded={Boolean(props.selected)}
                aria-label={t('details.open', { title: task.title })} onClick={(event) => {
                // Pointer gestures on the row already distinguish opening from dragging.
                if (event.detail === 0) props.onOpen?.()
              }}><Title task={task} done={done} /></button>
            )}
          </div>
          <div className="dsh-auto-todo-taskAttributes">
              {boardRow ? <span className="dsh-auto-todo-taskSchedule">
                <Glyph><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></Glyph>
                <span>
                  {recurrence !== null && <>{recurrence}{' · '}</>}
                  <time dateTime={task.start}>{task.start}</time>
                  {task.time && <> <time dateTime={task.time}>{task.time}</time></>}
                  {task.due && <>{' · '}{t('edit.due')} <time dateTime={task.due}>{task.due}</time></>}
                </span>
              </span> : recurrence !== null && <span className="dsh-auto-todo-pill">{recurrence}</span>}
              {priorityLabel}
              {labelChips}
              {blocked && <span className="dsh-auto-todo-pill dsh-auto-todo-blocked">{t('details.blocked')}</span>}
              {activity && <span className={activity === 'classifying' ? 'dsh-auto-todo-status' : 'dsh-auto-todo-fail'} role="status">{t(`status.${activity}`)}</span>}
          </div>
          {(indicator || props.workspaceLabel) && <div className="dsh-auto-todo-taskMeta">
            {indicator}
            {props.workspaceLabel && <span className="dsh-auto-todo-pill">{props.workspaceLabel}</span>}
          </div>}
        </div>
        {props.onCopy !== undefined && noteLinesFirst(task) && <button type="button" className="dsh-auto-todo-iconBtn" data-no-drag aria-label={props.copied ? t('copy.copied') : t('copy.copy')} onClick={props.onCopy}>{props.copied ? <CheckMark /> : <CopyMark />}</button>}
        {runButton}
        {runDetails}
        {props.paired !== undefined && <div className="dsh-auto-todo-pairBox"><span>{props.paired}</span><span>{task.title}</span></div>}
      </div>
    )
  }

  return execution === undefined ? render() : <TaskExecution execution={execution} task={task} date={date} t={t} render={render} />
}

function noteLinesFirst(task: Task): boolean {
  return task.notes[0]?.text.split('\n')[0]?.trim() === AI_NOTE
}

/** Render the shared outline frame for the board controls. */
export function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

function CopyMark() {
  return (
    <Glyph>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M5 15V5h10" />
    </Glyph>
  )
}

function CheckMark() {
  return <Glyph><path d="M5 12.5 9.5 17 19 7" /></Glyph>
}
