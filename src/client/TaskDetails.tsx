/** Structured task fields and append-only progress shown in the task dialog. */
import { useId, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { Translate } from './AutoTodoPage.tsx'
import type { Task, TaskPatch, TaskDetails as Details } from './board-model.ts'

const FIELDS = ['background', 'nextStep', 'acceptanceCriteria', 'blockedReason'] as const

export function TaskDetails({ task, t, onUpdate }: {
  task: Task
  t: Translate
  onUpdate: (patch: TaskPatch) => void | Promise<void>
}) {
  const [draft, setDraft] = useState<Details>({})
  const [entry, setEntry] = useState('')
  const [addingProgress, setAddingProgress] = useState(false)
  const detailsId = useId()
  const progressId = useId()
  const changes: Details = {}
  for (const field of FIELDS) {
    const value = draft[field]?.trim()
    if (value !== undefined && value !== (task.details?.[field] ?? '')) changes[field] = value
  }
  const progress = task.progress?.toSorted((a, b) => b.at - a.at) ?? []

  return (
    <>
      <form className="dsh-auto-todo-dialogSection dsh-auto-todo-taskSection" aria-labelledby={detailsId}
        onSubmit={(event) => {
          event.preventDefault()
          if (Object.keys(changes).length === 0) return
          const pending = onUpdate({ details: changes })
          const clearSaved = () => setDraft(current => {
            const next = { ...current }
            for (const field of FIELDS) {
              if (changes[field] !== undefined && current[field] === draft[field]) delete next[field]
            }
            return next
          })
          if (pending === undefined) clearSaved()
          else void pending.then(clearSaved, () => {})
        }}>
        <h3 id={detailsId}>{t('details.title')}</h3>
        <div className="dsh-auto-todo-dialogFields">
          {FIELDS.map(field => (
            <label key={field} className="dsh-auto-todo-fieldLabel">{t(`details.${field}`)}
              <textarea className="dsh-auto-todo-field" rows={2} value={draft[field] ?? task.details?.[field] ?? ''}
                onChange={(event) => { setDraft({ ...draft, [field]: event.target.value }) }} />
            </label>
          ))}
        </div>
        <Button type="submit" variant="outline" disabled={Object.keys(changes).length === 0}>{t('details.save')}</Button>
      </form>
      <section className="dsh-auto-todo-dialogSection dsh-auto-todo-taskSection" aria-labelledby={progressId}>
        <h3 id={progressId}>{t('progress.title')}</h3>
        {progress.length === 0 ? <p>{t('progress.empty')}</p> : (
          <ol className="dsh-auto-todo-timeline" role="list">
            {progress.map(({ at, source, text }, index) => {
              const date = new Date(at)
              return (
                <li key={`${at}-${source}-${index}`}>
                  <div className="dsh-auto-todo-progressMeta">
                    <strong>{t(`progress.${source}`)}</strong>
                    {Number.isFinite(date.getTime()) && (
                      <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                    )}
                  </div>
                  <p>{text}</p>
                </li>
              )
            })}
          </ol>
        )}
        <form className="dsh-auto-todo-progressForm" onSubmit={(event) => {
          event.preventDefault()
          const progressEntry = entry.trim()
          if (progressEntry === '' || addingProgress) return
          const pending = onUpdate({ progressEntry })
          if (pending === undefined) {
            setEntry('')
          } else {
            setAddingProgress(true)
            void pending.then(() => setEntry(current => current === entry ? '' : current), () => {})
              .finally(() => setAddingProgress(false))
          }
        }}>
          <label className="dsh-auto-todo-fieldLabel">{t('progress.entry')}
            <textarea className="dsh-auto-todo-field" rows={2} value={entry}
              onChange={(event) => { setEntry(event.target.value) }} />
          </label>
          <Button type="submit" variant="outline" disabled={addingProgress || entry.trim() === ''}>{t('progress.add')}</Button>
        </form>
      </section>
    </>
  )
}
