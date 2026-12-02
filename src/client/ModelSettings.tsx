/** Daily task model form and model list discovery. */
import { useEffect, useId, useRef, useState } from 'react'
import { Button, IconEyeOffOutlineRegular, IconEyeOutlineRegular, Input, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TaskModelGroup, TaskModelSettings, TaskModelUpdate } from '../types.ts'
import type { ModelActions } from './model-actions.ts'
import type { Translate } from './AutoTodoPage.tsx'

/**
 * Configure the route used for task classification.
 * @param props - model operations and localized copy.
 * @returns the model settings section.
 */
export function ModelSettings({ model, t }: { model: ModelActions; t: Translate }) {
  const [saved, setSaved] = useState<TaskModelSettings>()
  const [draft, setDraft] = useState<TaskModelUpdate>()
  const [groups, setGroups] = useState<TaskModelGroup[]>()
  const [catalogFailed, setCatalogFailed] = useState(false)
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const [names, setNames] = useState<string[]>([])
  const [pending, setPending] = useState<'saving' | 'listing' | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [notice, setNotice] = useState<'loadFailed' | 'saveFailed' | 'listFailed' | 'saved' | null>(null)
  const [reload, setReload] = useState(0)
  const listId = useId()
  const request = useRef<AbortController | null>(null)
  const life = useRef<AbortController | null>(null)

  function accept(settings: TaskModelSettings): void {
    setSaved(settings)
    setDraft({ mode: settings.mode, endpoint: settings.endpoint, model: settings.model,
      ...(settings.selection === undefined ? {} : { selection: settings.selection }),
    })
    setShowKey(false)
  }

  useEffect(() => {
    const controller = new AbortController()
    life.current = controller
    void model.settings().then((settings) => {
      if (!controller.signal.aborted) accept(settings)
    }, () => {
      if (!controller.signal.aborted) setNotice('loadFailed')
    })
    return () => {
      controller.abort()
      request.current?.abort()
    }
  }, [model, reload])

  const mode = draft?.mode
  useEffect(() => {
    const loadCatalog = model.dshModels
    if (mode !== 'dsh' || !loadCatalog) return
    let active = true
    setCatalogFailed(false)
    void Promise.resolve().then(loadCatalog).then(
      result => { if (active) setGroups(result) },
      () => { if (active) setCatalogFailed(true) },
    )
    return () => { active = false }
  }, [mode, model, catalogAttempt])

  if (draft === undefined || saved === undefined) return (
    <section className="dsh-auto-todo-settingsContent" aria-busy={notice === null}>
      <h2>{t('settings.model')}</h2>
      {notice === null ? <p role="status">{t('settings.loading')}</p> : (
        <div role="alert" className="dsh-auto-todo-settingsNotice">{t('settings.loadFailed')}
          <Button size="sm" variant="outline" onClick={() => { setNotice(null); setReload(count => count + 1) }}>{t('settings.retry')}</Button>
        </div>
      )}
    </section>
  )
  const busy = pending !== null
  const dirty = draft.mode !== saved.mode || draft.endpoint !== saved.endpoint || draft.model !== saved.model || Boolean(draft.key)
    || draft.selection?.provider !== saved.selection?.provider || draft.selection?.model !== saved.selection?.model
  const needsKey = draft.mode === 'jev' && !draft.key?.trim() && !(saved.keyConfigured && draft.endpoint === saved.endpoint)

  function change(patch: Partial<TaskModelUpdate>): void {
    setDraft(current => current === undefined ? current : { ...current, ...patch })
    setNotice(null)
  }

  async function save(update: TaskModelUpdate): Promise<void> {
    const signal = life.current?.signal
    setNotice(null)
    setPending('saving')
    try {
      const settings = await model.save(update)
      if (!signal?.aborted) {
        accept(settings)
        setNotice('saved')
      }
    } catch (_error) {
      if (!signal?.aborted) setNotice('saveFailed')
    } finally {
      if (!signal?.aborted) setPending(null)
    }
  }

  async function list(update: TaskModelUpdate): Promise<void> {
    const controller = new AbortController()
    request.current = controller
    setNotice(null)
    setNames([])
    setPending('listing')
    try {
      const models = await model.models(update, controller.signal)
      if (!controller.signal.aborted) {
        setNames([...new Set(models)])
        if (models.length === 0) setNotice('listFailed')
      }
    } catch (_error) {
      if (!controller.signal.aborted) setNotice('listFailed')
    } finally {
      if (!controller.signal.aborted) setPending(null)
    }
  }

  return (
    <section className="dsh-auto-todo-settingsContent">
      <h2>{t('settings.model')}</h2>
      <div className="dsh-auto-todo-settingsCard">
        <label className="dsh-auto-todo-settingRow">
          <span>{t('settings.route')}</span>
          <select className="dsh-auto-todo-field" value={draft.mode} disabled={busy} onChange={(event) => {
            change({ mode: event.target.value === 'jev' ? 'jev' : 'dsh' })
          }}>
            <option value="dsh">{t('settings.followDsh')}</option>
            <option value="jev">{t('settings.jev')}</option>
          </select>
        </label>
        {draft.mode === 'dsh' && (
          <label className="dsh-auto-todo-settingRow">
            <span>{t('settings.model')}</span>
            <select className="dsh-auto-todo-field" value={draft.selection === undefined ? '' : JSON.stringify([draft.selection.provider, draft.selection.model])}
              disabled={busy} onChange={(event) => {
                const value = event.target.value
                setDraft(current => {
                  if (current === undefined) return current
                  const { selection: _selection, ...rest } = current
                  for (const group of groups ?? []) {
                    const entry = group.models.find(item => JSON.stringify([group.id, item.id]) === value)
                    if (entry) return { ...rest, selection: { provider: group.id, model: entry.id } }
                  }
                  return rest
                })
                setNotice(null)
              }}>
              <option value="">{t('settings.defaultModel')} · {saved.dshProvider} / {saved.dshModel}</option>
              {draft.selection && !groups?.some(group => group.id === draft.selection?.provider && group.models.some(item => item.id === draft.selection?.model)) && (
                <option value={JSON.stringify([draft.selection.provider, draft.selection.model])}>{draft.selection.provider} / {draft.selection.model}</option>
              )}
              {groups?.map(group => <optgroup key={group.id} label={group.name}>
                {group.models.map(item => <option key={item.id} value={JSON.stringify([group.id, item.id])}>{item.name}</option>)}
              </optgroup>)}
            </select>
          </label>
        )}
      </div>
      {draft.mode === 'dsh' && catalogFailed && (
        <div role="alert" className="dsh-auto-todo-settingsNotice">{t('settings.dshListFailed')}
          <Button size="sm" variant="outline" onClick={() => { setCatalogAttempt(count => count + 1) }}>{t('settings.retry')}</Button>
        </div>
      )}
      {draft.mode === 'jev' && (
        <div className="dsh-auto-todo-settingsCard">
          <div className="dsh-auto-todo-sectionHeader">
            <div><h3>{t('settings.jev')}</h3><p>{t('settings.jevHelp')}</p></div>
            <Button variant="outline" size="sm" disabled={busy || needsKey} onClick={() => { void list(draft) }}>
              {t(pending === 'listing' ? 'settings.loading' : 'settings.fetch')}
            </Button>
          </div>
          <div className="dsh-auto-todo-settingRow">
            <label htmlFor={`${listId}-key`}>{t('settings.key')}</label>
            <div className="dsh-auto-todo-keyField">
              <Input className="dsh-auto-todo-settingInput" id={`${listId}-key`} type={showKey ? 'text' : 'password'} autoComplete="new-password" value={draft.key ?? ''}
                disabled={busy} placeholder={saved.keyConfigured && draft.endpoint === saved.endpoint ? t('settings.keySaved') : undefined}
                onChange={(event) => { setNames([]); change({ key: event.target.value }) }} />
              <Tooltip label={t(showKey ? 'settings.hideKey' : 'settings.showKey')}>
                <Button aria-label={t(showKey ? 'settings.hideKey' : 'settings.showKey')} disabled={!draft.key}
                  icon={showKey ? <IconEyeOffOutlineRegular /> : <IconEyeOutlineRegular />}
                  onClick={() => { setShowKey(current => !current) }} />
              </Tooltip>
            </div>
          </div>
          <label className="dsh-auto-todo-settingRow"><span>{t('settings.endpoint')}</span>
            <Input className="dsh-auto-todo-settingInput" type="url" value={draft.endpoint} disabled={busy}
              onChange={(event) => { setNames([]); change({ endpoint: event.target.value }) }} />
          </label>
          <label className="dsh-auto-todo-settingRow"><span>{t('settings.jevModel')}</span>
            <Input className="dsh-auto-todo-settingInput" list={listId} value={draft.model} placeholder="jev-latest" disabled={busy}
              onChange={(event) => { change({ model: event.target.value }) }} />
            <datalist id={listId}>{names.map(name => <option key={name} value={name} />)}</datalist>
          </label>
        </div>
      )}
      <div className="dsh-auto-todo-settingsFooter">
        {notice !== null && <span role={notice === 'saved' ? 'status' : 'alert'}>{t(`settings.${notice}`)}</span>}
        <Button variant="primary" disabled={busy || !dirty || needsKey} onClick={() => {
          const { key: _key, ...update } = draft
          if (draft.key?.trim()) update.key = draft.key
          void save(update)
        }}>{t(pending === 'saving' ? 'settings.saving' : 'settings.save')}</Button>
      </div>
    </section>
  )
}
