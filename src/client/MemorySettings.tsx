import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { AUTO_TODO_HINDSIGHT_BANK, DEFAULT_HINDSIGHT_ENDPOINT, type TaskHindsightStatus, type TaskMemorySettings } from '../types.ts'
import type { Translate } from './AutoTodoPage.tsx'
import type { ModelActions } from './model-actions.ts'

/** Configure how task preferences are learned and recalled. */
export function MemorySettings({ model, t }: { model: ModelActions; t: Translate }) {
  const [saved, setSaved] = useState<TaskMemorySettings>()
  const [draft, setDraft] = useState<TaskMemorySettings>()
  const [notice, setNotice] = useState<'loadFailed' | 'saveFailed' | 'saved' | null>(null)
  const [saving, setSaving] = useState(false)
  const [reload, setReload] = useState(0)
  const [status, setStatus] = useState<TaskHindsightStatus | 'checking'>('checking')
  const [statusAttempt, setStatusAttempt] = useState(0)
  const life = useRef<AbortController | null>(null)
  const headingId = useId()
  const helpId = useId()
  const available = model.memorySettings !== undefined && model.saveMemorySettings !== undefined

  useEffect(() => {
    if (!available) return
    const controller = new AbortController()
    life.current = controller
    setSaved(undefined)
    setDraft(undefined)
    setNotice(null)
    setSaving(false)
    void Promise.resolve().then(() => model.memorySettings?.()).then(settings => {
      if (!controller.signal.aborted && settings !== undefined) {
        setSaved(settings)
        setDraft(settings)
      }
    }, () => {
      if (!controller.signal.aborted) setNotice('loadFailed')
    })
    return () => { controller.abort() }
  }, [available, model, reload])

  const savedEndpoint = saved?.hindsightEndpoint ?? DEFAULT_HINDSIGHT_ENDPOINT
  const draftEndpoint = draft?.hindsightEndpoint ?? DEFAULT_HINDSIGHT_ENDPOINT
  const canCheck = Boolean(model.hindsightStatus && saved?.source === 'hindsight' &&
    draft?.source === 'hindsight' && draftEndpoint === savedEndpoint)

  useEffect(() => {
    const check = model.hindsightStatus
    if (!canCheck || !check) return
    let active = true
    setStatus('checking')
    void Promise.resolve().then(check).then(
      result => { if (active) setStatus(result) },
      () => { if (active) setStatus('unavailable') },
    )
    return () => { active = false }
  }, [canCheck, model, savedEndpoint, statusAttempt])

  const update: Partial<TaskMemorySettings> = {}
  if (saved !== undefined && draft !== undefined) {
    if (draft.enabled !== saved.enabled) update.enabled = draft.enabled
    if (draft.source !== saved.source) update.source = draft.source
    if (draftEndpoint !== savedEndpoint) update.hindsightEndpoint = draftEndpoint
  }
  const dirty = Object.keys(update).length > 0

  function change(patch: Partial<TaskMemorySettings>): void {
    setDraft(current => current === undefined ? current : { ...current, ...patch })
    setNotice(null)
  }

  async function save(): Promise<void> {
    const signal = life.current?.signal
    if (!signal || signal.aborted || saving || !dirty || !model.saveMemorySettings) return
    setSaving(true)
    setNotice(null)
    try {
      const settings = await model.saveMemorySettings(update)
      if (!signal.aborted) {
        setSaved(settings)
        setDraft(settings)
        setNotice('saved')
      }
    } catch (_error) {
      if (!signal.aborted) setNotice('saveFailed')
    } finally {
      if (!signal.aborted) setSaving(false)
    }
  }

  return (
    <section className="dsh-auto-todo-settingsContent" aria-labelledby={headingId}>
      <h2 id={headingId}>{t('memory.title')}</h2>
      {!available ? <p>{t('memory.unavailable')}</p> : notice === 'loadFailed' ? (
        <div className="dsh-auto-todo-settingsNotice">
          <p role="alert">{t('memory.loadFailed')}</p>
          <Button size="sm" variant="outline" onClick={() => { setReload(count => count + 1) }}>{t('settings.retry')}</Button>
        </div>
      ) : draft === undefined ? <p role="status">{t('settings.loading')}</p> : (
        <form className="dsh-auto-todo-settingsContent" onSubmit={event => {
          event.preventDefault()
          void save()
        }}>
          <div className="dsh-auto-todo-settingsCard">
            <label className="dsh-auto-todo-settingRow dsh-auto-todo-memoryToggle">
              <span>{t('memory.enabled')}</span>
              <input type="checkbox" role="switch" checked={draft.enabled} disabled={saving} aria-describedby={helpId}
                onChange={event => { change({ enabled: event.target.checked }) }} />
            </label>
            <p id={helpId} className="dsh-auto-todo-memoryHelp">{t('memory.help')}</p>
            <label className="dsh-auto-todo-settingRow">
              <span>{t('memory.source')}</span>
              <select className="dsh-auto-todo-field" value={draft.source} disabled={saving} onChange={event => {
                change({ source: event.target.value === 'hindsight' ? 'hindsight' : 'markdown' })
              }}>
                <option value="markdown">{t('memory.markdown')}</option>
                <option value="hindsight">{t('memory.hindsight')}</option>
              </select>
            </label>
          </div>
          {draft.source === 'hindsight' && (
            <div className="dsh-auto-todo-settingsCard">
              <label className="dsh-auto-todo-settingRow">
                <span>{t('memory.hindsightEndpoint')}</span>
                <input className="dsh-auto-todo-field" type="url" value={draftEndpoint} disabled={saving}
                  placeholder={DEFAULT_HINDSIGHT_ENDPOINT} onChange={event => { change({ hindsightEndpoint: event.target.value }) }} />
              </label>
              <div className="dsh-auto-todo-settingRow"><span>{t('memory.hindsightBank')}</span><code>{AUTO_TODO_HINDSIGHT_BANK}</code></div>
              <div className="dsh-auto-todo-settingRow">
                <span>{t('memory.hindsightConnection')}</span>
                <div>
                  <span role="status" aria-label={t('memory.hindsightConnection')}>{t(canCheck ? `memory.hindsight.${status}`
                    : model.hindsightStatus ? 'memory.hindsight.saveToCheck' : 'memory.hindsight.unavailable')}</span>
                  {canCheck && <Button type="button" size="sm" variant="outline" disabled={saving || status === 'checking'}
                    onClick={() => { setStatusAttempt(attempt => attempt + 1) }}>{t('memory.hindsightRefresh')}</Button>}
                </div>
              </div>
            </div>
          )}
          <div className="dsh-auto-todo-settingsFooter">
            <span role="status">{saving ? t('settings.saving') : notice === 'saved' ? t('settings.saved') : null}</span>
            {notice === 'saveFailed' && <span role="alert">{t('memory.saveFailed')}</span>}
            <Button type="submit" variant="primary" disabled={saving || !dirty}>{t('settings.save')}</Button>
          </div>
        </form>
      )}
    </section>
  )
}
