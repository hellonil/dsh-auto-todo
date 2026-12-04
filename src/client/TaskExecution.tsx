import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Glyph } from './TaskControls.tsx'
import type { Translate } from './AutoTodoPage.tsx'
import { getTaskRun, taskRunKey, type Task, type TaskRun } from './board-model.ts'
import { newExecutionRequestId, type ExecutionActions, type ExecutionStatus } from './execution-actions.ts'

interface TaskExecutionProps {
  task: Task
  date: string
  t: Translate
  execution: ExecutionActions
  render: (status: ExecutionStatus | undefined, button: ReactNode, details: ReactNode, failed: boolean) => ReactNode
}

const EMPTY_SESSION_DIRECTORY = { byId: {} }
const emptySessionSource: NonNullable<ExecutionActions['sessions']> = {
  getSnapshot: () => EMPTY_SESSION_DIRECTORY, subscribe: () => () => {},
}

function useSessionStatus(sessionId: string | undefined, execution: ExecutionActions | undefined): ExecutionStatus | undefined {
  const [live, setLive] = useState<{ sessionId: string; status: ExecutionStatus }>()
  useEffect(() => {
    if (!sessionId || !execution) return
    let active = true
    const stop = execution.watch(sessionId, status => {
      if (active) setLive({ sessionId, status })
    })
    return () => { active = false; stop() }
  }, [execution, sessionId])
  return sessionId ? live?.sessionId === sessionId ? live.status : 'unknown' : undefined
}

export function useTaskRunStatus(run: TaskRun | undefined, execution: ExecutionActions | undefined): ExecutionStatus | undefined {
  const status = useSessionStatus(run?.status === 'submitted' ? run.sessionId : undefined, execution)
  if (run?.status === 'failed') return 'failed'
  return run ? status ?? 'unknown' : undefined
}

export function TaskExecution(props: TaskExecutionProps) {
  return <TaskExecutionForOccurrence key={`${props.task.id}:${taskRunKey(props.task, props.date)}`} {...props} />
}

function TaskExecutionForOccurrence({ task, date, t, execution, render }: TaskExecutionProps) {
  const formId = useId()
  const [expanded, setExpanded] = useState(false)
  const [workspace, setWorkspace] = useState<string>()
  const [sessionChoice, setSessionChoice] = useState<{ workspaceId: string; sessionId: string }>()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ kind: 'failed' | 'uncertain'; detail?: string }>()
  const [openFailed, setOpenFailed] = useState(false)
  const [receipt, setReceipt] = useState<TaskRun>()
  const inFlight = useRef(false)
  const restoreFocus = useRef(false)
  const play = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLSelectElement>(null)
  const stored = getTaskRun(task, date)
  const run = receipt && (!stored || (receipt.requestId === stored.requestId && stored.status === 'starting')
    || (receipt.startedAt ?? 0) > (stored.startedAt ?? 0)) ? receipt : stored
  const sessionId = run?.sessionId
  const trackedStatus = useTaskRunStatus(run, execution)
  const workspaces = useSyncExternalStore(execution.list.subscribe, execution.list.getSnapshot)
  const canStart = run === undefined || run.status === 'failed'
  const preferredWorkspace = task.workspaceId ?? workspaces?.find(item => item.title === 'default-workspace')?.workspaceId
  const selected = sessionId && run ? run.workspaceId : workspace ?? preferredWorkspace ?? ''
  const selectedWorkspace = workspaces?.find(item => item.workspaceId === selected)
  const sessionIds = selectedWorkspace?.sessionIds ?? []
  const selectedSession = sessionId ?? (sessionChoice?.workspaceId === selected ? sessionChoice.sessionId : undefined)
  const sessionUnavailable = Boolean(selectedSession && !sessionId && !sessionIds.includes(selectedSession))
  const canSubmit = Boolean(selectedWorkspace && !sessionUnavailable && text.trim())
  const sessionSource = (expanded && execution.sessions) || emptySessionSource
  const { byId } = useSyncExternalStore(sessionSource.subscribe, sessionSource.getSnapshot)
  const sessionLabel = (id: string) => byId[id]?.title?.trim() || byId[id]?.displayTitle?.trim() || id
  const previewStatus = useSessionStatus(expanded && canStart && !sessionUnavailable ? selectedSession : undefined, execution)

  useEffect(() => {
    if (expanded) picker.current?.focus()
    else if (!busy && restoreFocus.current) {
      restoreFocus.current = false
      play.current?.focus()
    }
  }, [expanded, busy])

  const status: ExecutionStatus | undefined = busy ? 'unknown'
    : error ? error.kind === 'failed' ? 'failed' : 'unknown'
    : previewStatus ?? trackedStatus
  const launchIssue = !busy && (error?.kind ?? (run?.status === 'failed' ? 'failed' : undefined))

  function dismiss() {
    restoreFocus.current = true
    setExpanded(false)
    setSessionChoice(undefined)
    if (!busy && play.current && !play.current.disabled) play.current.focus()
  }

  function openSession() {
    if (!sessionId) return
    try { execution.open(sessionId); setOpenFailed(false) }
    catch { setOpenFailed(true) }
  }

  const button = <button ref={play} type="button" data-no-drag className="dsh-auto-todo-iconBtn dsh-auto-todo-runToggle"
      disabled={busy || (!canStart && !sessionId)} aria-label={t(canStart ? 'run.configure' : 'run.open')}
      title={t(canStart ? 'run.configure' : 'run.open')} aria-expanded={canStart ? expanded : undefined}
      aria-controls={expanded && canStart ? formId : undefined} onClick={() => {
        if (!canStart) { openSession(); return }
        if (expanded) { dismiss(); return }
        setError(undefined)
        if (!text) setText(task.title)
        setExpanded(true)
      }}><Glyph><path d="M8 5.5v13l10-6.5z" /></Glyph></button>
  const details = (launchIssue || openFailed || (sessionId && canStart) || (expanded && canStart)) && <div data-no-drag className="dsh-auto-todo-runDetails">
      {launchIssue && <span role="alert">{t(`run.${launchIssue}`)}{error?.detail && ` · ${error.detail}`}</span>}
      {openFailed && <span role="alert">{t('run.openFailed')}</span>}
      {sessionId && canStart && <button type="button" className="dsh-auto-todo-today" onClick={openSession}>{t('run.open')}</button>}
      {expanded && canStart && <form id={formId} className="dsh-auto-todo-runForm" onSubmit={event => {
        event.preventDefault()
        if (inFlight.current || !canSubmit) return
        inFlight.current = true
        setBusy(true)
        setError(undefined)
        void (async () => {
          let sent = false
          try {
            const requestId = newExecutionRequestId()
            sent = true
            const result = await execution.start({
              taskId: task.id, date, workspaceId: selected, text: text.trim(), requestId,
              ...(selectedSession ? { sessionId: selectedSession } : {}),
            })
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
            onChange={event => { setWorkspace(event.target.value); setSessionChoice(undefined); setError(undefined) }}>
            <option value="">{t('run.selectWorkspace')}</option>
            {workspaces?.map(item => <option key={item.workspaceId} value={item.workspaceId} title={item.path}>
              {item.title && workspaces.some(other => other.workspaceId !== item.workspaceId && other.title === item.title)
                ? `${item.title} — ${item.path}` : item.title || item.path}
            </option>)}
          </select>
        </label>
        {!workspaces?.length && <span role="status">{t(workspaces === null ? 'run.workspaceUnavailable' : workspaces === undefined ? 'run.loading' : 'run.noWorkspaces')}</span>}
        <label className="dsh-auto-todo-fieldLabel">{t('run.session')}
          <select className="dsh-auto-todo-field" value={selectedSession ?? ''}
            disabled={busy || Boolean(sessionId) || !selectedWorkspace}
            onChange={event => {
              const id = event.target.value
              setSessionChoice(id ? { workspaceId: selected, sessionId: id } : undefined)
              setError(undefined)
            }}>
            <option value="">{t('run.newSession')}</option>
            {selectedSession && !sessionIds.includes(selectedSession) &&
              <option value={selectedSession} disabled>{sessionUnavailable ? t('run.sessionUnavailable') : sessionLabel(selectedSession)}</option>}
            {sessionIds.map(id => <option key={id} value={id}>{sessionLabel(id)}</option>)}
          </select>
        </label>
        <label className="dsh-auto-todo-fieldLabel">{t('run.text')}
          <textarea className="dsh-auto-todo-field" rows={3} maxLength={32_000} value={text} disabled={busy} onChange={event => { setText(event.target.value) }} />
        </label>
        <div className="dsh-auto-todo-runActions">
          <button type="button" className="dsh-auto-todo-today" disabled={busy} onClick={dismiss}>{t('run.cancel')}</button>
          <button type="submit" className="dsh-auto-todo-today" disabled={busy || !canSubmit}>{t('run.execute')}</button>
        </div>
      </form>}
    </div>
  return render(status, button, details, Boolean(launchIssue))
}
