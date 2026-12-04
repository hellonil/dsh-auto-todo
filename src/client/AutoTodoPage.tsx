/**
 * Tasks panel: a date board, tag filter, and stats.
 * The page keeps viewing state and uses the board store for task edits.
 */

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import {
  Button, IconChevronDownOutlineRegular, IconDatabaseOutlineRegular, IconChecklistOutlineRegular, Input, Menu, Modal,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  addDays, barTags, columnNotice, copyBody, edgeIndex,
  getTaskRun, isBoard, isTaskCompleted, boardDate, passedDragThreshold, pointerBand, PRIORITIES, rowsFor, taskPriority,
  unfinishedDays, weekdayIndex, weekStart,
  type Board, type Column, type DragSubject, type DropTarget, type Task,
} from './board-model.ts'
import {
  activity, clampHeatEnd, columnRate, heatOrigin, heatWeeks, percentOf, rateBetween, tagInsight,
  type HeatCell,
} from './board-stats.ts'
import type { BoardActions } from './board-store.ts'
import type { ModelActions } from './model-actions.ts'
import type { ExecutionActions } from './execution-actions.ts'
import { useTaskRunStatus } from './TaskExecution.tsx'
import type { TaskActions, TaskActivity } from './task-actions.ts'
import { ModelSettings } from './ModelSettings.tsx'
import { MemorySettings } from './MemorySettings.tsx'
import { EditTag, type TagDraft } from './EditTag.tsx'
import { Glyph, submitEnter, tagPaint, TaskInput, TaskRow, TaskRunIndicator } from './TaskControls.tsx'

/** Services injected into the daily task board. */
export interface AutoTodoInjected {
  /** Current time in epoch milliseconds. */
  now: () => number
  actions: BoardActions
  model: ModelActions
  tasks: TaskActions
  execution?: ExecutionActions | undefined
  hooks: { board: HostObservable<Board>; activity: HostObservable<TaskActivity> }
}

/** Framework props for the tasks main panel. */
export type AutoTodoPageProps = InjectFace<AutoTodoInjected> & PropsLocale<'autoTodo'>

const noWorkspaces = () => undefined
const noWorkspaceSubscription = () => () => {}

type PageId = 'tasks' | 'stats' | 'settings'
/** Daily task dictionary translator. */
export type Translate = AutoTodoPageProps['t']

const WEEKDAYS = ['weekday.0', 'weekday.1', 'weekday.2', 'weekday.3', 'weekday.4', 'weekday.5', 'weekday.6'] as const
const SHORT_WEEKDAYS = ['weekday.short.0', 'weekday.short.1', 'weekday.short.2', 'weekday.short.3', 'weekday.short.4', 'weekday.short.5', 'weekday.short.6'] as const

function dayText(iso: string, t: Translate): string {
  const [year, month, day] = iso.split('-')
  const weekday = WEEKDAYS[weekdayIndex(iso)] ?? 'weekday.0'
  return `${year}/${month}/${day} ${t(weekday)}`
}

/**
 * Render the tasks panel.
 * @param props - board store, clock, and copy.
 * @returns the tasks or stats page.
 */
export function AutoTodoPage({ useBoard, useActivity, actions, model, tasks, execution, now, t }: AutoTodoPageProps) {
  const workspaces = useSyncExternalStore(execution?.list.subscribe ?? noWorkspaceSubscription, execution?.list.getSnapshot ?? noWorkspaces)
  const workspaceLabels = new Map(workspaces?.map(item => [item.workspaceId,
    item.title === 'default-workspace' ? t('edit.defaultWorkspace') : item.title || item.path]))
  const stored = useBoard(state => state)
  const board = isBoard(stored) ? stored : null
  const [page, setPage] = useState<PageId>('tasks')
  const [width, setWidth] = useState(() => window.innerWidth || 1280)
  const [filter, setFilter] = useState<string[]>([])
  const [drafts, setDrafts] = useState<Record<Column, string>>({ must: '', optional: '' })
  const [editing, setEditing] = useState<string | null>(null)
  const drawerTitleId = useId()
  const drawerHeading = useRef<HTMLHeadingElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; subject: DragSubject } | null>(null)
  const activityState = useActivity(state => state)
  const [syncOpen, setSyncOpen] = useState(false)
  const [syncDate, setSyncDate] = useState<string>()
  const [syncDatesOpen, setSyncDatesOpen] = useState(false)
  const syncDatesId = useId()
  const syncSourceLabel = useId()
  const syncSourceValue = useId()
  const syncSourceButton = useRef<HTMLButtonElement>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [inboxOpen, setInboxOpen] = useState(false)
  const inboxId = useId()
  const [settingsPage, setSettingsPage] = useState<'model' | 'memory' | 'tags'>('model')
  const [memoryOpened, setMemoryOpened] = useState(false)
  const [tagDraft, setTagDraft] = useState<TagDraft | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [noteEdit, setNoteEdit] = useState<{ taskId: string; noteId: string | null; draft: string } | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [dragging, setDragging] = useState<DragSubject | null>(null)
  const [preview, setPreview] = useState<DropTarget | null>(null)
  const [heatEnd, setHeatEnd] = useState<string | null>(null)
  const [heatWidth, setHeatWidth] = useState(640)
  const [tooltip, setTooltip] = useState<{ date: string; detail: string; x: number; y: number } | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const heatRef = useRef<HTMLDivElement>(null)
  const filterTimer = useRef<number | null>(null)
  const boardRef = useRef<Board | null>(board)
  const filterRef = useRef(filter)
  boardRef.current = board
  filterRef.current = filter
  const today = boardDate(now())

  useEffect(() => {
    const onResize = (): void => { setWidth(window.innerWidth || 1280) }
    window.addEventListener('resize', onResize)
    return () => { window.removeEventListener('resize', onResize) }
  }, [])

  useEffect(() => () => {
    if (filterTimer.current !== null) window.clearTimeout(filterTimer.current)
  }, [])
  useEffect(() => {
    const node = heatRef.current
    if (node === null || page !== 'stats') return undefined
    const measure = (): void => { setHeatWidth(node.clientWidth || 320) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [page])

  useEffect(() => {
    if (tooltip === null) return undefined
    const hide = (): void => { setTooltip(null) }
    window.addEventListener('scroll', hide, true)
    return () => { window.removeEventListener('scroll', hide, true) }
  }, [tooltip])

  const dialogTask = board?.tasks.find(task => task.id === editing)
  const drawerTaskId = page === 'tasks' ? dialogTask?.id : undefined
  useEffect(() => {
    if (drawerTaskId === undefined) return
    const trigger = [...(pageRef.current?.querySelectorAll<HTMLElement>('[data-kind="task"]') ?? [])]
      .find(row => row.dataset.id === drawerTaskId)?.querySelector<HTMLButtonElement>('.dsh-auto-todo-taskTitle')
    const dismissOutside = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || drawerRef.current?.contains(target)) return
      const taskRow = target.closest('[data-task-summary]')
      if (taskRow && pageRef.current?.contains(taskRow) && !target.closest('[data-no-drag]')) return
      closeEditor()
    }
    document.addEventListener('click', dismissOutside, true)
    drawerHeading.current?.focus()
    return () => {
      document.removeEventListener('click', dismissOutside, true)
      if (document.activeElement === document.body) trigger?.focus({ preventScroll: true })
    }
  }, [drawerTaskId])

  if (board === null) {
    return <button type="button" onClick={() => { actions.reset(today) }}>{t('board.reset')}</button>
  }

  const narrow = width < 960
  function closeEditor(): void {
    setNoteEdit(null)
    setEditing(null)
  }

  function openEditor(id: string): void {
    setNoteEdit(null)
    setEditing(id)
  }

  function add(column: Column, title: string): void {
    if (title.trim() === '' || board === null) return
    tasks.addTask(column, title, board.viewedDate, filter, now())
    setDrafts(state => ({ ...state, [column]: '' }))
  }

  function targetAt(x: number, y: number, subject: DragSubject, allowGrouping = true): DropTarget | null {
    const root = pageRef.current
    const current = boardRef.current
    if (root === null || current === null) return null
    const sourceColumn = (subject.kind === 'task' ? current.tasks : current.groups).find(item => item.id === subject.id)?.column
    const rows = [...root.querySelectorAll<HTMLElement>('[data-row]')].reverse()
    for (const row of rows) {
      const rowId = row.dataset.id
      if (rowId === undefined) continue
      if (rowId === subject.id && row.dataset.kind === subject.kind) continue
      const rect = row.getBoundingClientRect()
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue
      const band = pointerBand(y - rect.top, rect.height)
      const column: Column = row.dataset.column === 'optional' ? 'optional' : 'must'
      if (!allowGrouping && sourceColumn !== column) return { kind: 'append', column }
      const ids = rowsFor(current, column, current.viewedDate, filterRef.current)
        .map(item => item.kind === 'group' ? item.group.id : item.task.id)
      if (row.dataset.kind === 'group') {
        if (subject.kind === 'task' && band === 'middle') return { kind: 'join', groupId: rowId }
        const edge = band === 'before' ? 'before' : 'after'
        return { kind: 'insert', column, index: edgeIndex(ids, subject.id, rowId, edge) }
      }
      if (row.dataset.child === 'true' && subject.kind === 'task') {
        const groupId = row.dataset.group
        const parent = row.parentElement
        if (groupId === undefined || parent === null) continue
        const childIds = [...parent.querySelectorAll<HTMLElement>('[data-child]')]
          .flatMap((item) => {
            const id = item.dataset.id
            return id === undefined ? [] : [id]
          })
        const edge = band === 'before' ? 'before' : 'after'
        return { kind: 'child', groupId, index: edgeIndex(childIds, subject.id, rowId, edge) }
      }
      if (subject.kind === 'task' && band === 'middle') return { kind: 'pair', taskId: rowId }
      const edge = band === 'before' ? 'before' : 'after'
      return { kind: 'insert', column, index: edgeIndex(ids, subject.id, rowId, edge) }
    }
    for (const body of root.querySelectorAll<HTMLElement>('[data-column-drop]')) {
      const rect = body.getBoundingClientRect()
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        const column: Column = body.dataset.column === 'optional' ? 'optional' : 'must'
        return { kind: 'append', column }
      }
    }
    return null
  }

  function onRowPointerDown(event: ReactPointerEvent, subject: DragSubject): void {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('[data-no-drag]')) return
    const startX = event.clientX
    const startY = event.clientY
    let moved = false
    let hoverTimer = 0
    const previewRef = { current: null as DropTarget | null }
    const move = (ev: PointerEvent): void => {
      if (!moved && !passedDragThreshold(ev.clientX - startX, ev.clientY - startY)) return
      if (!moved) {
        moved = true
        setDragging(subject)
        document.getSelection()?.removeAllRanges()
      }
      const next = targetAt(ev.clientX, ev.clientY, subject)
      const hold = next?.kind === 'pair' || next?.kind === 'join'
      const same = JSON.stringify(previewRef.current) === JSON.stringify(next)
      if (hold && !same) {
        window.clearTimeout(hoverTimer)
        previewRef.current = null
        setPreview(null)
        hoverTimer = window.setTimeout(() => {
          previewRef.current = next
          setPreview(next)
        }, 200)
        return
      }
      if (!hold) {
        window.clearTimeout(hoverTimer)
        previewRef.current = next
        setPreview(next)
      }
    }
    const up = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.clearTimeout(hoverTimer)
      setDragging(null)
      const landed = previewRef.current
      setPreview(null)
      if (!moved) {
        if (subject.kind === 'task') openEditor(subject.id)
        return
      }
      const immediate = targetAt(ev.clientX, ev.clientY, subject)
      if (landed && (landed.kind === 'pair' || landed.kind === 'join') && JSON.stringify(landed) === JSON.stringify(immediate)) {
        actions.applyDrop(subject, landed, boardRef.current?.viewedDate)
      } else {
        const drop = immediate?.kind === 'pair' || immediate?.kind === 'join'
          ? targetAt(ev.clientX, ev.clientY, subject, false) : immediate
        if (drop && drop.kind !== 'pair' && drop.kind !== 'join') actions.applyDrop(subject, drop, boardRef.current?.viewedDate)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  function openMenu(event: React.MouseEvent, subject: DragSubject): void {
    if ((event.target as HTMLElement).closest('[data-no-drag]')) return
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, subject })
  }

  async function copyTask(task: Task): Promise<void> {
    try {
      await navigator.clipboard.writeText(copyBody(task))
      setCopied(task.id)
      window.setTimeout(() => { setCopied(current => current === task.id ? null : current) }, 1200)
    } catch (error: unknown) {
      // The clipboard can reject the write. The icon stays on the copy glyph.
      void error
    }
  }

  const menuTask = menu?.subject.kind === 'task' ? board.tasks.find(task => task.id === menu.subject.id) : undefined
  const menuSessionId = menuTask === undefined ? undefined : getTaskRun(menuTask, board.viewedDate)?.sessionId
  const busy = menuTask !== undefined && activityState[menuTask.id] === 'classifying'
  const syncDays = syncOpen ? unfinishedDays(board, board.viewedDate, today).toReversed() : []
  const syncSource = syncDays.find(day => day.date === syncDate) ?? syncDays[0]

  function collapseSyncDates(): void {
    setSyncDatesOpen(false)
    syncSourceButton.current?.focus()
  }

  function heatCopy(cell: HeatCell): { date: string; detail: string } {
    const [year, month, day] = cell.date.split('-')
    const date = t('heatmap.date', { year, month: Number(month), day: Number(day) })
    if (cell.band === 'future') return { date, detail: t('heatmap.future') }
    if (cell.band === 'none') return { date, detail: t('heatmap.none') }
    if (cell.band === 'zero') return { date, detail: t('heatmap.zero', { total: cell.total }) }
    const percent = Math.round(cell.done / cell.total * 100)
    const band = cell.band === 'low' ? 'heatmap.band.low' : cell.band === 'mid' ? 'heatmap.band.mid' : 'heatmap.band.high'
    return { date, detail: t('heatmap.rate', { band: t(band), done: cell.done, total: cell.total, percent }) }
  }

  function showTip(cell: HeatCell, node: HTMLElement): void {
    const rect = node.getBoundingClientRect()
    const copy = heatCopy(cell)
    const widthGuess = 220
    const center = rect.left + rect.width / 2
    const x = Math.min(Math.max(center, widthGuess / 2 + 8), window.innerWidth - widthGuess / 2 - 8)
    setTooltip({ ...copy, x, y: rect.top })
  }

  const origin = heatOrigin(board, today)
  const end = clampHeatEnd(heatEnd ?? weekStart(today), today, origin)
  const heatGap = heatWidth < 420 ? 3 : 5
  const heatSize = heatWidth < 420 ? 10 : 16
  const weekCount = Math.min(53, Math.max(4, Math.floor((heatWidth - 16) / (heatSize + heatGap))))
  const weeks = heatWeeks(board, today, end, weekCount)
  const atStart = end === weekStart(origin)
  const atEnd = end === weekStart(today)
  const stats = page === 'stats' ? {
    recent: rateBetween(board, addDays(today, -6), today),
    previous: rateBetween(board, addDays(today, -13), addDays(today, -7)),
    month: rateBetween(board, addDays(today, -29), today),
    activity: activity(board, today),
    tags: tagInsight(board, today),
  } : null

  return (
    <div ref={pageRef} data-tasks-page={page === 'tasks' ? '' : undefined}
      className={`dsh-auto-todo-page ${narrow ? 'dsh-auto-todo-narrow' : ''} ${dragging ? 'dsh-auto-todo-grabbing' : ''}`}>
      <div className="dsh-auto-todo-main">
        <header className="dsh-auto-todo-header">
          <nav className="dsh-auto-todo-switcher" aria-label={t('panel')}>
            {(['tasks', 'stats', 'settings'] as const).map(id => (
              <Button key={id} type="button" size="sm" variant="ghost" className="dsh-auto-todo-switchBtn"
                aria-current={page === id ? 'page' : undefined}
                onClick={() => { setPage(id); setTooltip(null); closeEditor() }}>
                {t(`nav.${id}`)}
              </Button>
            ))}
          </nav>
          {page === 'tasks' && (
            <div className="dsh-auto-todo-dateTools">
              <button type="button" className="dsh-auto-todo-iconBtn" aria-label={t('header.previous')} onClick={() => { actions.setViewedDate(addDays(board.viewedDate, -1)) }}><Chevron dir="left" /></button>
              <span className="dsh-auto-todo-date">{dayText(board.viewedDate, t)}</span>
              <button type="button" className="dsh-auto-todo-iconBtn" aria-label={t('header.next')} onClick={() => { actions.setViewedDate(addDays(board.viewedDate, 1)) }}><Chevron dir="right" /></button>
              <button type="button" className="dsh-auto-todo-today" onClick={() => { actions.setViewedDate(today) }}>{t('header.today')}</button>
              <button type="button" className="dsh-auto-todo-iconBtn" aria-label={t('header.sync')} onClick={() => {
                setSyncDate(undefined)
                setSyncDatesOpen(false)
                setSyncOpen(true)
              }}><SyncMark /></button>
            </div>
          )}
        </header>
        <div className="dsh-auto-todo-pageBody" data-task-editor={drawerTaskId !== undefined ? '' : undefined}>
        {page === 'tasks' && (
          <div className="dsh-auto-todo-boardContent">
            <section className="dsh-auto-todo-board">
              {(['must', 'optional'] as const).map((column) => {
                const rows = rowsFor(board, column, board.viewedDate, filter)
                const notice = columnNotice(board, column, board.viewedDate, filter)
                const rate = columnRate(board, board.viewedDate, column)
                return (
                  <section key={column} className="dsh-auto-todo-column" data-column-drop data-column={column}
                    aria-label={t(column === 'must' ? 'column.must' : 'column.optional')}
                    data-drop-active={preview?.kind === 'append' && preview.column === column ? 'true' : undefined}>
                    <div className="dsh-auto-todo-columnHead">
                      {column === 'must' ? <>
                        <span>{t('column.must')}</span>
                        <Ring rate={rate} label={rate === null ? t('column.progressEmpty') : t('column.progress', { percent: percentOf(rate) })} />
                        <button type="button" className="dsh-auto-todo-iconBtn dsh-auto-todo-iconDanger" aria-label={t('header.clear')}
                          onClick={() => { setClearOpen(true) }}><TrashMark /></button>
                      </> : (
                        <button type="button" className="dsh-auto-todo-inboxToggle" aria-controls={inboxId} aria-expanded={inboxOpen}
                          onClick={() => { setInboxOpen(open => !open) }}>
                          <span>{t('column.optional')}</span><IconChevronDownOutlineRegular size={16} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="dsh-auto-todo-columnContent" id={column === 'optional' ? inboxId : undefined}
                      hidden={column === 'optional' && !inboxOpen}>
                    {(column === 'must' || inboxOpen) && <>
                    <TaskInput label={t(column === 'must' ? 'add.must' : 'add.optional')} value={drafts[column]}
                      onChange={(value) => { setDrafts(state => ({ ...state, [column]: value })) }}
                      onSubmit={(title) => { add(column, title) }} />
                    <div className="dsh-auto-todo-list" data-column-body data-column={column} style={{ maxHeight: board.listHeight }}>
                      {notice !== null && <p className="dsh-auto-todo-empty">{t(notice === 'empty' ? 'empty.column' : 'empty.filtered')}</p>}
                      {rows.map((row, index) => {
                        const line = preview?.kind === 'insert' && preview.column === column && preview.index === index
                          ? <div key={`line-${column}-${index}`} className="dsh-auto-todo-insert" /> : null
                        if (row.kind === 'task') {
                          return [line, <TaskRow key={row.task.id} task={row.task} tags={board.tags}
                            date={board.viewedDate} t={t} execution={execution}
                            workspaceLabel={row.task.workspaceId ? workspaceLabels.get(row.task.workspaceId) ?? t('edit.missingWorkspace') : t('edit.defaultWorkspace')}
                            activity={activityState[row.task.id]}
                            copied={copied === row.task.id} collapsed={dragging?.id === row.task.id && (preview?.kind === 'pair' || preview?.kind === 'join')}
                            paired={preview?.kind === 'pair' && preview.taskId === row.task.id ? board.tasks.find(item => item.id === dragging?.id)?.title : undefined}
                            onPointerDown={(event) => { onRowPointerDown(event, { kind: 'task', id: row.task.id }) }}
                            onMenu={(event) => { openMenu(event, { kind: 'task', id: row.task.id }) }}
                            selected={drawerTaskId === row.task.id} onOpen={() => { openEditor(row.task.id) }}
                            onToggle={() => {
                              actions.setCompleted(
                                row.task.id,
                                board.viewedDate,
                                !isTaskCompleted(row.task, board.viewedDate),
                              )
                            }}
                            onCopy={() => { void copyTask(row.task) }} />]
                        }
                        return [line, <GroupRow
                          key={row.group.id}
                          groupId={row.group.id}
                          title={row.group.title}
                          tasks={row.tasks}
                          column={column}
                          renaming={renaming === row.group.id} draft={renameDraft} t={t} board={board}
                          activityState={activityState} copied={copied} dragging={dragging} preview={preview} execution={execution} workspaceLabels={workspaceLabels}
                          onRenameDraft={setRenameDraft}
                          onStartRename={() => { setRenaming(row.group.id); setRenameDraft(row.group.title) }}
                          onCommitRename={() => { actions.renameGroup(row.group.id, renameDraft); setRenaming(null) }}
                          onCancelRename={() => { setRenaming(null) }}
                          onPointerDown={onRowPointerDown} onMenu={openMenu} onOpen={openEditor} selectedId={drawerTaskId}
                          onToggle={(id) => {
                            const task = row.tasks.find(item => item.id === id)
                            if (task === undefined) return
                            actions.setCompleted(id, board.viewedDate, !isTaskCompleted(task, board.viewedDate))
                          }}
                          onCopy={(id) => {
                            const task = board.tasks.find(item => item.id === id)
                            if (task !== undefined) void copyTask(task)
                          }} />]
                      })}
                      {preview?.kind === 'insert' && preview.column === column && preview.index === rows.length && <div className="dsh-auto-todo-insert" />}
                    </div>
                    </>}
                    </div>
                  </section>
                )
              })}
              <div className="dsh-auto-todo-resize" data-resize role="separator" aria-orientation="horizontal" aria-label={t('nav.tasks')}
                onPointerDown={(event) => {
                  const startY = event.clientY
                  const start = board.listHeight
                  const move = (ev: PointerEvent): void => { actions.setListHeight(start + ev.clientY - startY, window.innerHeight || 800) }
                  const up = (): void => {
                    window.removeEventListener('pointermove', move)
                    window.removeEventListener('pointerup', up)
                  }
                  window.addEventListener('pointermove', move)
                  window.addEventListener('pointerup', up)
                }} />
            </section>
            <div className="dsh-auto-todo-tags">
              {barTags(board, board.viewedDate).map((tag) => {
                const paint = tagPaint(tag.color)
                return (
                  <span key={tag.id} className={`dsh-auto-todo-tag ${paint.className} ${filter.includes(tag.id) ? 'dsh-auto-todo-tagOn' : ''} ${tag.pinned ? 'dsh-auto-todo-tagPinned' : ''}`}
                    style={paint.style}
                    title={tag.description || undefined}
                    onClick={() => {
                      window.clearTimeout(filterTimer.current as number)
                      filterTimer.current = window.setTimeout(() => {
                        setFilter(current => current.includes(tag.id) ? current.filter(id => id !== tag.id) : [...current, tag.id])
                      }, 220)
                    }}
                    onDoubleClick={() => {
                      window.clearTimeout(filterTimer.current as number)
                      setTagDraft({ id: tag.id, name: tag.name, description: tag.description, color: tag.color })
                    }}>
                    {tag.name}
                    <button
                      type="button"
                      className={tag.pinned ? `dsh-auto-todo-pin dsh-auto-todo-pinOn` : 'dsh-auto-todo-pin'}
                      data-no-drag
                      aria-label={tag.pinned ? t('pin.unpin') : t('pin.pin')}
                      aria-pressed={tag.pinned}
                      onClick={(event) => { event.stopPropagation(); actions.togglePin(tag.id) }}
                    >
                      <PinMark filled={tag.pinned} />
                    </button>
                  </span>
                )
              })}
            </div>
          </div>
        )}
        {page === 'stats' && stats !== null && (
          <>
            <section className="dsh-auto-todo-card">
              <h2>{t('activity.title')}</h2>
              <div className="dsh-auto-todo-activity">
                {([['activity.active', stats.activity.activeDays], ['activity.current', stats.activity.current], ['activity.longest', stats.activity.longest]] as const).map(([key, value]) => (
                  <p key={key}><strong>{value}</strong><span>{t('activity.unit')}</span><small>{t(key)}</small></p>
                ))}
              </div>
              <div ref={heatRef} className="dsh-auto-todo-heat" style={{ ['--heat-gap' as string]: `${heatGap}px`, ['--heat-size' as string]: `${heatSize}px` }}>
                <div className="dsh-auto-todo-heatWeekdays">
                  {SHORT_WEEKDAYS.map(key => <span key={key}>{t(key)}</span>)}
                </div>
                <div className="dsh-auto-todo-heatGrid">
                  {weeks.map(week => (
                    <div key={week.days[0]?.date} className="dsh-auto-todo-heatWeek">
                      {week.days.map((cell) => {
                        const copy = heatCopy(cell)
                        return (
                          <div key={cell.date} role="gridcell" tabIndex={0} data-band={cell.band} data-heat-cell data-col={cell.date}
                            className="dsh-auto-todo-cell" aria-label={`${copy.date} ${copy.detail}`}
                            onMouseEnter={(event) => { showTip(cell, event.currentTarget) }}
                            onMouseLeave={() => { setTooltip(null) }}
                            onClick={(event) => { showTip(cell, event.currentTarget) }}
                            onFocus={(event) => { showTip(cell, event.currentTarget) }}
                            onBlur={() => { setTooltip(null) }} />
                        )
                      })}
                      <span className="dsh-auto-todo-month">{week.month === null ? '' : t('heatmap.month', { month: week.month })}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="dsh-auto-todo-legend">
                {(['none', 'zero', 'low', 'mid', 'high'] as const).map(band => (
                  <span key={band}><i data-band={band} />{t(`heatmap.legend.${band}`)}</span>
                ))}
              </div>
              <div className="dsh-auto-todo-heatNav">
                <button type="button" className="dsh-auto-todo-heatBtn" aria-label={t('heatmap.earlier')} disabled={atStart} onClick={() => { setTooltip(null); setHeatEnd(clampHeatEnd(addDays(end, -7 * weekCount), today, origin)) }}><Chevron dir="left" /></button>
                <button type="button" className="dsh-auto-todo-heatBtn" aria-label={t('heatmap.later')} disabled={atEnd} onClick={() => { setTooltip(null); setHeatEnd(clampHeatEnd(addDays(end, 7 * weekCount), today, origin)) }}><Chevron dir="right" /></button>
              </div>
            </section>
            <section className="dsh-auto-todo-card">
              <h2>{t('insights.title')}</h2>
              <div className="dsh-auto-todo-insights">
                <Insight number={stats.recent.rate === null ? t('dash') : t('insight.rate.percent', { percent: percentOf(stats.recent.rate) })}
                  module={t('insight.rate.module')} caption={stats.recent.rate === null ? '' : t('insight.rate.caption')}
                  body={stats.recent.total === 0 ? t('insight.rate.none') : t('insight.rate.body', {
                    done: stats.recent.done,
                    previous: stats.previous.rate === null ? t('insight.rate.missing') : t('insight.rate.percent', { percent: percentOf(stats.previous.rate) }),
                    recent: t('insight.rate.percent', { percent: percentOf(stats.month.rate) }),
                  })} />
                <Insight number={String(stats.activity.current)} module={t('insight.streak.module')} caption={t('insight.streak.caption')}
                  body={`${t('insight.streak.body', {
                    active: stats.activity.activeDays,
                    current: stats.activity.current,
                    longest: stats.activity.longest,
                  })}${stats.activity.weakest === null
                    ? ''
                    : t('insight.streak.weakest', { weekday: t(WEEKDAYS[stats.activity.weakest] ?? 'weekday.0') })}`} />
                <Insight number={stats.tags.completed === null ? t('dash') : String(stats.tags.completed)} module={t('insight.tags.module')}
                  caption={stats.tags.completed === null ? '' : t('insight.tags.caption')}
                  body={stats.tags.completed === null ? t('insight.tags.none') : `${t('insight.tags.body', { count: stats.tags.completed })}${stats.tags.stalled.length === 0 ? '' : t('insight.tags.stalled', { names: stats.tags.stalled.join('、') })}`} />
              </div>
            </section>
            {tooltip !== null && (
              <div className="dsh-auto-todo-tip" style={{ left: tooltip.x, top: tooltip.y }} role="tooltip">
                <strong>{tooltip.date}</strong>
                <span>{tooltip.detail}</span>
              </div>
            )}
          </>
        )}
        {page === 'settings' && (
          <div className="dsh-auto-todo-settings">
            <nav className="dsh-auto-todo-settingsNav" aria-label={t('nav.settings')}>
              <Button icon={<IconDatabaseOutlineRegular />} className="dsh-auto-todo-settingsTab"
                aria-current={settingsPage === 'model' ? 'page' : undefined} onClick={() => { setSettingsPage('model') }}>{t('settings.model')}</Button>
              <Button icon={(
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 5.5a3 3 0 0 0-5.8-1A4 4 0 0 0 3.5 11a4 4 0 0 0 1.8 6.5 3.5 3.5 0 0 0 6.7 1.1 3.5 3.5 0 0 0 6.7-1.1 4 4 0 0 0 1.8-6.5 4 4 0 0 0-2.7-6.5 3 3 0 0 0-5.8 1v13.1Z" />
                  <path d="M6.2 4.5a3 3 0 0 0 1.3 3M17.8 4.5a3 3 0 0 1-1.3 3M3.5 11a3.5 3.5 0 0 1 3.5 0m13.5 0a3.5 3.5 0 0 0-3.5 0M5.3 17.5a3.5 3.5 0 0 1 2.7-3m10.7 3a3.5 3.5 0 0 0-2.7-3" />
                </svg>
              )} className="dsh-auto-todo-settingsTab"
                aria-current={settingsPage === 'memory' ? 'page' : undefined} onClick={() => {
                  setMemoryOpened(true)
                  setSettingsPage('memory')
                }}>{t('memory.title')}</Button>
              <Button icon={<IconChecklistOutlineRegular />} className="dsh-auto-todo-settingsTab"
                aria-current={settingsPage === 'tags' ? 'page' : undefined} onClick={() => { setSettingsPage('tags') }}>{t('tags.settings')}</Button>
            </nav>
            <div hidden={settingsPage !== 'model'}><ModelSettings model={model} t={t} /></div>
            {memoryOpened && <div hidden={settingsPage !== 'memory'}><MemorySettings model={model} t={t} /></div>}
            {settingsPage === 'tags' && (
              <section className="dsh-auto-todo-settingsContent">
                <div className="dsh-auto-todo-sectionHeader">
                  <h2>{t('tags.settings')}</h2>
                  <Button variant="outline" size="sm" onClick={() => { setTagDraft({ name: '', description: '', color: 'blue' }) }}>{t('tags.add')}</Button>
                </div>
                {board.tags.length === 0 ? <p>{t('tags.empty')}</p> : (
                  <ul className="dsh-auto-todo-settingsList">
                    {board.tags.map((tag) => {
                      const paint = tagPaint(tag.color)
                      return (
                        <li key={tag.id} className="dsh-auto-todo-settingsCard">
                          <div className="dsh-auto-todo-sectionHeader">
                            <div className="dsh-auto-todo-tagDetails">
                              <h3><i aria-hidden="true" className={`dsh-auto-todo-dot ${paint.className}`} style={paint.style} />{tag.name}</h3>
                              {tag.description && <p>{tag.description}</p>}
                            </div>
                            <Button variant="outline" size="sm" onClick={() => { setTagDraft(tag) }}>{t('menu.edit')}</Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      {drawerTaskId !== undefined && dialogTask !== undefined && (
        <section key={dialogTask.id} ref={drawerRef} role="dialog" aria-labelledby={drawerTitleId} className="dsh-auto-todo-taskDrawer"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
            event.stopPropagation()
            closeEditor()
          }}>
          <header className="dsh-auto-todo-drawerHead">
            <DrawerHeading task={dialogTask} date={board.viewedDate} execution={execution} t={t}
              id={drawerTitleId} headingRef={drawerHeading}
              onRename={title => { actions.updateTask(dialogTask.id, { title }) }} />
            <Button type="button" variant="ghost" aria-label={t('edit.close')} onClick={closeEditor}>
              <Glyph><path d="m6 6 12 12M18 6 6 18" /></Glyph>
            </Button>
          </header>
          <div className="dsh-auto-todo-taskContent">
          <div className="dsh-auto-todo-dialogFields">
            <label className="dsh-auto-todo-fieldLabel">{t('edit.start')}<Input type="date" value={dialogTask.start} onChange={(event) => { actions.updateTask(dialogTask.id, { start: event.target.value }) }} /></label>
            <div className="dsh-auto-todo-dueField">
              <label className="dsh-auto-todo-fieldLabel">{t('edit.due')}<Input type="date" value={dialogTask.due ?? ''} onChange={(event) => { actions.updateTask(dialogTask.id, { due: event.target.value || null }) }} /></label>
              {dialogTask.due !== null && <Button size="sm" className="dsh-auto-todo-clearDue" onClick={() => { actions.updateTask(dialogTask.id, { due: null }) }}>{t('edit.clearDue')}</Button>}
            </div>
            <label className="dsh-auto-todo-fieldLabel">{t('edit.time')}<Input type="time" value={dialogTask.time ?? ''} onChange={(event) => { actions.updateTask(dialogTask.id, { time: event.target.value }) }} /></label>
            <label className="dsh-auto-todo-fieldLabel">{t('edit.recurrence')}
              <select className="dsh-auto-todo-field" value={dialogTask.recurrence} onChange={(event) => {
                const recurrence = event.target.value
                if (recurrence === 'none' || recurrence === 'daily' || recurrence === 'weekday') actions.updateTask(dialogTask.id, { recurrence })
              }}>
                <option value="none">{t('edit.recurrenceNone')}</option>
                <option value="daily">{t('edit.recurrenceDaily')}</option>
                <option value="weekday">{t('edit.recurrenceWeekday')}</option>
              </select>
            </label>
            <label className="dsh-auto-todo-fieldLabel">{t('run.workspace')}
              <select className="dsh-auto-todo-field" value={dialogTask.workspaceId ?? ''}
                onChange={event => { actions.updateTask(dialogTask.id, { workspaceId: event.target.value || null }) }}>
                <option value="">{t('edit.defaultWorkspace')}</option>
                {dialogTask.workspaceId && !workspaces?.some(item => item.workspaceId === dialogTask.workspaceId) &&
                  <option value={dialogTask.workspaceId} disabled>{t('edit.missingWorkspace')}</option>}
                {workspaces?.map(item => <option key={item.workspaceId} value={item.workspaceId} title={item.path}>
                  {item.title === 'default-workspace' ? t('edit.defaultWorkspace') : item.title || item.path}
                  {workspaces.some(other => other.workspaceId !== item.workspaceId && other.title === item.title) ? ' — ' + item.path : ''}
                </option>)}
              </select>
            </label>
            <label className="dsh-auto-todo-fieldLabel">{t('edit.priority')}
              <select className="dsh-auto-todo-field" value={taskPriority(dialogTask)} onChange={(event) => {
                const priority = PRIORITIES.find(value => value === event.target.value)
                if (priority !== undefined) actions.updateTask(dialogTask.id, { priority })
              }}>
                {PRIORITIES.map(priority => <option key={priority} value={priority}>{priority}</option>)}
              </select>
            </label>
          </div>
          <section className="dsh-auto-todo-editorTags" aria-label={t('tags.settings')}>
            <h3 className="dsh-auto-todo-editorTagsHeading">{t('tags.settings')}</h3>
            <div className="dsh-auto-todo-editorTagList">
              {board.tags.length === 0 && <p>{t('edit.tagsEmpty')}</p>}
              {board.tags.map((tag) => {
                const paint = tagPaint(tag.color)
                const on = dialogTask.tagIds.includes(tag.id)
                return (
                  <button key={tag.id} type="button" className={`dsh-auto-todo-tag ${paint.className}`} style={paint.style} aria-pressed={on}
                    onClick={() => { actions.toggleTaskTag(dialogTask.id, tag.id) }}>{tag.name}</button>
                )
              })}
            </div>
          </section>
          <section className="dsh-auto-todo-dialogSection dsh-auto-todo-taskSection">
            <h3>{t('edit.notes')}</h3>
            {dialogTask.notes.length === 0 && <p>{t('edit.notesEmpty')}</p>}
            {dialogTask.notes.map((note) => {
              const long = note.text.split('\n').length > 3 || note.text.length > 140
              const open = expanded[note.id] === true
              return (
                <article key={note.id} className={open ? 'dsh-auto-todo-noteOpen' : 'dsh-auto-todo-note'}>
                  {noteEdit?.noteId === note.id ? (
                    <textarea className="dsh-auto-todo-field" aria-label={t('edit.notes')} value={noteEdit.draft} onChange={(event) => { setNoteEdit({ ...noteEdit, draft: event.target.value }) }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && noteEdit !== null) { event.preventDefault(); setNoteEdit(null) }
                        else submitEnter(event, () => { actions.updateNote(dialogTask.id, note.id, noteEdit.draft); setNoteEdit(null) })
                      }} />
                  ) : (
                    <button type="button" className="dsh-auto-todo-noteText" onClick={() => { setNoteEdit({ taskId: dialogTask.id, noteId: note.id, draft: note.text }) }}>{note.text}</button>
                  )}
                  {long && <Button size="sm" onClick={() => { setExpanded(state => ({ ...state, [note.id]: !open })) }}>{t(open ? 'note.collapse' : 'note.expand')}</Button>}
                  <Button size="sm" className="dsh-auto-todo-danger" onClick={() => { actions.deleteNote(dialogTask.id, note.id) }}>{t('note.delete')}</Button>
                </article>
              )
            })}
            <textarea className="dsh-auto-todo-field" aria-label={t('note.placeholder')} placeholder={t('note.placeholder')} value={noteEdit?.noteId === null ? noteEdit.draft : ''}
              onChange={(event) => { setNoteEdit({ taskId: dialogTask.id, noteId: null, draft: event.target.value }) }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && noteEdit !== null) { event.preventDefault(); setNoteEdit(null) }
                else submitEnter(event, () => {
                  if (noteEdit?.noteId === null) {
                    actions.addNote(dialogTask.id, noteEdit.draft)
                    setNoteEdit(null)
                  }
                })
              }} />
          </section>
          </div>
          <footer className="dsh-auto-todo-drawerFoot">
            <Button className="dsh-auto-todo-danger" onClick={() => { actions.deleteTask(dialogTask.id); closeEditor() }}>{t('edit.delete')}</Button>
            <Button variant="primary" onClick={closeEditor}>{t('edit.close')}</Button>
          </footer>
        </section>
      )}
        </div>
      </div>
      {syncOpen && (
        <Modal open title={t('sync.title')} closeLabel={t('edit.close')} description={t('sync.body')} onClose={() => { setSyncOpen(false) }}
          className="dsh-auto-todo-syncDialog" contentClassName="dsh-auto-todo-syncContent"
          onKeyDownCapture={(event) => {
            if (event.key !== 'Escape' || !syncDatesOpen || event.nativeEvent.isComposing) return
            event.preventDefault()
            collapseSyncDates()
          }}
          footer={<>
            <Button variant="outline" onClick={() => { setSyncOpen(false) }}>{t('edit.cancel')}</Button>
            <Button variant="primary" disabled={syncSource === undefined} onClick={() => {
              if (syncSource === undefined) return
              actions.syncDay(syncSource.date, board.viewedDate)
              setSyncOpen(false)
            }}>{t('sync.confirm')}</Button>
          </>}>
          <div className="dsh-auto-todo-fieldLabel">
            <span id={syncSourceLabel}>{t('sync.source')}</span>
            <Button ref={syncSourceButton} variant="outline" className="dsh-auto-todo-syncRow"
              aria-labelledby={`${syncSourceLabel} ${syncSourceValue}`} aria-controls={syncDatesId}
              aria-expanded={syncDatesOpen && syncSource !== undefined} disabled={syncSource === undefined}
              onClick={() => { setSyncDatesOpen(open => !open) }}>
              <span id={syncSourceValue}>{syncSource === undefined ? t('sync.noSource') : dayText(syncSource.date, t)}</span>
              <IconChevronDownOutlineRegular size={14} />
            </Button>
            <div id={syncDatesId} hidden={!syncDatesOpen || syncSource === undefined}>
              {syncDatesOpen && <ul className="dsh-auto-todo-settingsList">
                {syncDays.map(day => (
                  <li key={day.date}>
                    <Button variant="outline" className="dsh-auto-todo-syncRow" aria-pressed={syncSource?.date === day.date} onClick={() => {
                      setSyncDate(day.date)
                      collapseSyncDates()
                    }}>
                      <span>{dayText(day.date, t)}</span><span>{t('sync.count', { count: day.count })}</span>
                    </Button>
                  </li>
                ))}
              </ul>}
            </div>
          </div>
          {syncSource !== undefined && <p className="dsh-auto-todo-muted" role="status">
            {t('sync.preview', { source: dayText(syncSource.date, t), target: dayText(board.viewedDate, t) })}
          </p>}
        </Modal>
      )}
      {clearOpen && (
        <Modal open title={t('header.clear')} closeLabel={t('edit.close')} description={t('clear.prompt')} onClose={() => { setClearOpen(false) }}
          footer={<button type="button" className="dsh-auto-todo-danger" onClick={() => { actions.clearDay(board.viewedDate); setClearOpen(false) }}>{t('clear.confirm')}</button>} />
      )}
      {tagDraft !== null && <EditTag initial={tagDraft} board={board} t={t} actions={actions} model={model}
        onClose={() => { setTagDraft(null) }} onDelete={(id) => { setFilter(current => current.filter(value => value !== id)) }} />}
      {menu !== null && (
        <Menu open portal contextual anchor={null} anchorPoint={{ x: menu.x, y: menu.y }} submenuBackLabel={t('edit.close')} onClose={() => { setMenu(null) }}
          items={menu.subject.kind === 'group'
            ? [{ id: 'dissolve', label: t('menu.dissolve') }]
            : [
              { id: 'edit', label: t('menu.edit') },
              ...(execution !== undefined && menuSessionId !== undefined ? [{ id: 'open-session', label: t('run.open') }] : []),
              { id: 'classify', label: t('menu.classify'), disabled: menuTask === undefined || busy },
            ]}
          onSelect={(id) => {
            const subject = menu.subject
            setMenu(null)
            if (subject.kind === 'group') actions.dissolveGroup(subject.id)
            else if (id === 'edit') openEditor(subject.id)
            else if (id === 'open-session' && menuSessionId !== undefined) void execution?.open(menuSessionId)
            else if (id === 'classify' && menuTask !== undefined) void tasks.classifyTask(menuTask.id)
          }} />
      )}
    </div>
  )
}

function DrawerHeading({ task, date, execution, t, id, headingRef, onRename }: {
  task: Task; date: string; execution: ExecutionActions | undefined; t: Translate
  id: string; headingRef: React.RefObject<HTMLHeadingElement>; onRename: (title: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelled = useRef(false)
  const run = getTaskRun(task, date)
  const status = useTaskRunStatus(run, execution)
  return <div className="dsh-auto-todo-drawerHeading">
    <h2 id={id} ref={headingRef} tabIndex={-1} aria-label={task.title}>
      <span className="dsh-auto-todo-drawerTitleFrame">
        <span className="dsh-auto-todo-drawerTitle" aria-hidden="true">{draft ?? task.title}{'\u200b'}</span>
        <textarea className="dsh-auto-todo-drawerTitle" aria-label={t('edit.name')} rows={1}
          readOnly={draft === null} value={draft ?? task.title}
          onFocus={() => {
            cancelled.current = false
            setDraft(task.title)
          }}
          onChange={event => { setDraft(event.target.value) }}
          onBlur={event => {
            const title = event.currentTarget.value.trim()
            if (!cancelled.current && title && title !== task.title) onRename(title)
            setDraft(null)
          }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
            event.preventDefault()
            event.stopPropagation()
            cancelled.current = event.key === 'Escape'
            event.currentTarget.blur()
            headingRef.current?.focus()
          }} />
      </span>
    </h2>
    <TaskRunIndicator status={status} launchFailed={run?.status === 'failed'} t={t} showLabel />
  </div>
}

function Ring({ rate, label }: { rate: number | null; label: string }) {
  const length = 2 * Math.PI * 6
  const offset = rate === null ? length : length * (1 - rate)
  return (
    <svg className="dsh-auto-todo-ring" viewBox="0 0 16 16" role="img" aria-label={label} style={{ ['--offset' as string]: String(offset), ['--length' as string]: String(length) }}>
      <circle cx="8" cy="8" r="6" className="dsh-auto-todo-ringTrack" />
      <circle cx="8" cy="8" r="6" className="dsh-auto-todo-ringValue" />
    </svg>
  )
}

function GroupRow(props: {
  groupId: string
  title: string
  tasks: Task[]
  column: Column
  renaming: boolean
  draft: string
  t: Translate
  board: Board
  activityState: TaskActivity
  execution?: ExecutionActions | undefined
  copied: string | null
  dragging: DragSubject | null
  preview: DropTarget | null
  onRenameDraft: (value: string) => void
  onStartRename: () => void
  onCommitRename: () => void
  onCancelRename: () => void
  onPointerDown: (event: ReactPointerEvent, subject: DragSubject) => void
  onMenu: (event: React.MouseEvent, subject: DragSubject) => void
  onOpen: (id: string) => void
  selectedId: string | undefined
  workspaceLabels: ReadonlyMap<string, string>
  onToggle: (id: string) => void
  onCopy: (id: string) => void
}) {
  const joining = props.preview?.kind === 'join' && props.preview.groupId === props.groupId
  return (
    <div className="dsh-auto-todo-group" data-row data-kind="group" data-id={props.groupId} data-column={props.column}
      onPointerDown={(event) => { props.onPointerDown(event, { kind: 'group', id: props.groupId }) }}
      onContextMenu={(event) => { props.onMenu(event, { kind: 'group', id: props.groupId }) }}>
      {props.renaming ? (
        <input data-no-drag value={props.draft} aria-label={props.t('group.untitled')}
          onChange={(event) => { props.onRenameDraft(event.target.value) }}
          onBlur={props.onCommitRename}
          onKeyDown={(event) => {
            if (event.key === 'Escape') props.onCancelRename()
            else submitEnter(event, props.onCommitRename)
          }} />
      ) : (
        <strong onDoubleClick={props.onStartRename}>{props.title.trim() === '' ? props.t('group.untitled') : props.title}</strong>
      )}
      {props.tasks.map(task => (
        <TaskRow key={task.id} task={task} tags={props.board.tags} date={props.board.viewedDate} t={props.t} child selected={props.selectedId === task.id}
          activity={props.activityState[task.id]} copied={props.copied === task.id} execution={props.execution}
          workspaceLabel={task.workspaceId ? props.workspaceLabels.get(task.workspaceId) ?? props.t('edit.missingWorkspace') : props.t('edit.defaultWorkspace')}
          collapsed={props.dragging?.id === task.id && (props.preview?.kind === 'pair' || props.preview?.kind === 'join')}
          paired={undefined}
          onPointerDown={(event) => { event.stopPropagation(); props.onPointerDown(event, { kind: 'task', id: task.id }) }}
          onMenu={(event) => { event.stopPropagation(); props.onMenu(event, { kind: 'task', id: task.id }) }}
          onOpen={() => { props.onOpen(task.id) }}
          onToggle={() => { props.onToggle(task.id) }}
          onCopy={() => { props.onCopy(task.id) }} />
      ))}
      {joining && <div className="dsh-auto-todo-pairBox" />}
    </div>
  )
}

function Insight({ number, module, caption, body }: { number: string; module: string; caption: string; body: string }) {
  return (
    <article className="dsh-auto-todo-insight">
      <strong>{number}</strong>
      <p className="dsh-auto-todo-caption">{caption === '' ? module : `${module} · ${caption}`}</p>
      <p>{body}</p>
    </article>
  )
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return <Glyph>{dir === 'left' ? <path d="M15 6 9 12l6 6" /> : <path d="M9 6l6 6-6 6" />}</Glyph>
}

function SyncMark() {
  return (
    <Glyph>
      <path d="M20 12a8 8 0 0 0-14.2-5" />
      <path d="M4 4v5h5" />
      <path d="M4 12a8 8 0 0 0 14.2 5" />
      <path d="M20 20v-5h-5" />
    </Glyph>
  )
}

function TrashMark() {
  return (
    <Glyph>
      <path d="M5 7h14" />
      <path d="M9 7V5h6v2" />
      <path d="M8 7l1 12h6l1-12" />
    </Glyph>
  )
}

function PinMark({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 4h8l-1 6 3 3H6l3-3z" fill={filled ? 'currentColor' : 'none'} />
      <path d="M12 13v7" />
    </svg>
  )
}
