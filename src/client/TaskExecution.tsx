import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Glyph } from './TaskControls.tsx'
import type { Translate } from './AutoTodoPage.tsx'
import { getTaskRun, taskRunKey, type Task, type TaskRun } from './board-model.ts'
import { newExecutionRequestId, type ExecutionActions, type ExecutionStatus } from './execution-actions.ts'

export function TaskExecution(props: { task: Task; date: string; t: Translate; execution: ExecutionActions }) {
  return <TaskExecutionForOccurrence key={`${props.task.id}:${taskRunKey(props.task, props.date)}`} {...props} />
}

function TaskExecutionForOccurrence({ task, date, t, execution }: { task: Task; date: string; t: Translate; execution: ExecutionActions }) {
  const formId = useId()
  const [expanded, setExpanded] = useState(false)
  const [workspace, setWorkspace] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ kind: 'failed' | 'uncertain'; detail?: string }>()
  const [openFailed, setOpenFailed] = useState(false)
  const [receipt, setReceipt] = useState<TaskRun>()
  const [live, setLive] = useState<{ sessionId: string; status: ExecutionStatus }>()
  const [expired, setExpired] = useState(false)
  const inFlight = useRef(false)
  const restoreFocus = useRef(false)
  const play = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLSelectElement>(null)
  const stored = getTaskRun(task, date)
  const run = receipt && (!stored || (receipt.requestId === stored.requestId && stored.status === 'starting')
    || (receipt.startedAt ?? 0) > (stored.startedAt ?? 0)) ? receipt : stored
  const sessionId = run?.sessionId
  const tracked = run?.status === 'submitted' ? sessionId : undefined
  const workspaces = useSyncExternalStore(execution.list.subscribe, execution.list.getSnapshot)
  const canStart = run === undefined || run.status === 'failed'
  const selected = sessionId && run ? run.workspaceId : workspace

  useEffect(() => tracked ? execution.watch(tracked, status => { setLive({ sessionId: tracked, status }) }) : undefined, [execution, tracked])
  useEffect(() => {
    setExpired(false)
    if (run?.status !== 'starting') return undefined
    const remaining = (run.startedAt ?? 0) + 60_000 - Date.now()
    if (remaining <= 0) { setExpired(true); return undefined }
    const timer = setTimeout(() => { setExpired(true) }, remaining)
    return () => { clearTimeout(timer) }
  }, [run?.requestId, run?.startedAt, run?.status])
  useEffect(() => {
    if (expanded) picker.current?.focus()
    else if (!busy && restoreFocus.current) {
      restoreFocus.current = false
      play.current?.focus()
    }
  }, [expanded, busy])

  const status = busy ? 'starting'
    : error?.kind ?? ((expired && run?.status === 'starting') ? 'uncertain'
      : run?.status === 'submitted' ? (live && live.sessionId === tracked ? live.status : 'submitted')
      : run?.status)

  function dismiss() {
    restoreFocus.current = true
    setExpanded(false)
    if (!busy && play.current && !play.current.disabled) play.current.focus()
  }

  function openSession() {
    if (!sessionId) return
    try { execution.open(sessionId); setOpenFailed(false) }
    catch { setOpenFailed(true) }
  }

  return <>
    <button ref={play} type="button" data-no-drag className="dsh-auto-todo-iconBtn dsh-auto-todo-runToggle"
      disabled={busy || (!canStart && !sessionId)} aria-label={t(canStart ? 'run.configure' : 'run.open')}
      title={t(canStart ? 'run.configure' : 'run.open')} aria-expanded={canStart ? expanded : undefined}
      aria-controls={expanded && canStart ? formId : undefined} onClick={() => {
        if (!canStart) { openSession(); return }
        if (expanded) { dismiss(); return }
        setError(undefined)
        if (!text) setText(task.title)
        setExpanded(true)
      }}><Glyph><path d="M8 5.5v13l10-6.5z" /></Glyph></button>
    {(status || openFailed || (expanded && canStart)) && <div data-no-drag className="dsh-auto-todo-runDetails">
      {status && <span className="dsh-auto-todo-runStatus" role={error ? 'alert' : 'status'}>{t(`run.${status}`)}{error?.detail && ` · ${error.detail}`}</span>}
      {openFailed && <span role="alert">{t('run.unavailable')}</span>}
      {sessionId && canStart && <button type="button" className="dsh-auto-todo-today" onClick={openSession}>{t('run.open')}</button>}
      {expanded && canStart && <form id={formId} className="dsh-auto-todo-runForm" onSubmit={event => {
        event.preventDefault()
        if (inFlight.current || !text.trim() || !workspaces?.some(item => item.workspaceId === selected)) return
        inFlight.current = true
        setBusy(true)
        setError(undefined)
        void (async () => {
          let sent = false
          try {
            const requestId = newExecutionRequestId()
            sent = true
            const result = await execution.start({ taskId: task.id, date, workspaceId: selected, text: text.trim(), requestId })
            setReceipt(result)
            if (result.status !== 'failed') dismiss()
          } catch (reason: unknown) {
            const info = reason as { code?: unknown; message?: unknown } | null
            const code = typeof info?.code === 'string' ? info.code : undefined
            const definite = !sent || code === 'autoTodo/executionInvalid' || code === 'autoTodo/executionUnavailable'
              || code === 'autoTodo/executionForbidden' || code === 'gateway/bad-request'
            const detail = sent && typeof info?.message === 'string' ? info.message.slice(0, 240) : undefined
            setError({ kind: definite ? 'failed' : 'uncertain', ...(detail ? { detail } : {}) })
          } finally {
            inFlight.current = false
            setBusy(false)
          }
        })()
      }} onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) { event.stopPropagation(); dismiss() }
      }}>
        <label className="dsh-auto-todo-fieldLabel">{t('run.workspace')}
          <select ref={picker} className="dsh-auto-todo-field" value={selected} disabled={busy || Boolean(sessionId) || !workspaces?.length}
            onChange={event => { setWorkspace(event.target.value) }}>
            <option value="">{t('run.selectWorkspace')}</option>
            {workspaces?.map(item => <option key={item.workspaceId} value={item.workspaceId} title={item.path}>
              {item.title && workspaces.some(other => other.workspaceId !== item.workspaceId && other.title === item.title)
                ? `${item.title} — ${item.path}` : item.title || item.path}
            </option>)}
          </select>
        </label>
        {!workspaces?.length && <span role="status">{t(workspaces === null ? 'run.unavailable' : workspaces === undefined ? 'run.loading' : 'run.noWorkspaces')}</span>}
        <label className="dsh-auto-todo-fieldLabel">{t('run.text')}
          <textarea className="dsh-auto-todo-field" rows={3} maxLength={32_000} value={text} disabled={busy} onChange={event => { setText(event.target.value) }} />
        </label>
        <div className="dsh-auto-todo-runActions">
          <button type="button" className="dsh-auto-todo-today" disabled={busy} onClick={dismiss}>{t('run.cancel')}</button>
          <button type="submit" className="dsh-auto-todo-today" disabled={busy || !text.trim() || !workspaces?.some(item => item.workspaceId === selected)}>{t('run.execute')}</button>
        </div>
      </form>}
    </div>}
  </>
}
