/** Mount the daily task board and the right-sidebar list. */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from 'dsh-auto-todo/remote'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { IconChecklistOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { AutoTodoIcon } from './AutoTodoIcon.tsx'
import { TodayMustTitle } from './TodayMust.tsx'
import { WorkspaceMain, WorkspaceSidebar } from './WorkspacePanels.tsx'
import { loadDshModels, type ModelActions } from './model-actions.ts'
import { captureBoardImport } from './board-seed.ts'
import { createWorkspaceBoard } from './workspace-board.ts'
import { createTaskActions } from './task-actions.ts'
import { createExecutionActions } from './execution-actions.ts'
import type { TaskRun } from './board-model.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { mountSelectionTask } from './selection-task.ts'
import boardCss from './AutoTodoPage.css?inline'
import selectionCss from './selection-task.css?inline'

/** Sidebar entry and main panel id. */
export const PANEL_ID = 'auto-todo' as MainPanelId

/** Services required to register the panel. */
export const inject = ['slots', 'locale', 'remote', 'sidebarRightTabs']

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Tasks and stats copy. */
    'autoTodo': keyof typeof zh
  }
}

/**
 * Register the tasks panel for this plugin's lifetime.
 * @param ctx - client plugin context.
 * @returns nothing. Disposing the plugin removes the panel and the dictionaries.
 */
export function mountBoard(ctx: Context): void {
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.pluginCss = 'dsh-auto-todo'
    style.textContent = boardCss + '\n' + selectionCss
    document.head.appendChild(style)
    return () => { style.remove() }
  }, 'auto-todo: board styles')
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'auto-todo: dictionaries')
  const t = ctx.locale.bind(NS)
  const importSource = captureBoardImport()
  const api = ctx.remote.autoTodoModel
  const workspace = createWorkspaceBoard({
    boardSnapshot: revision => read(api.boardSnapshot(revision)),
    boardImport: snapshot => read(api.boardImport(snapshot)),
    boardApply: operation => read(api.boardApply(operation)),
  }, importSource)
  const { store, status, retry: retrySync } = workspace
  type WorkspaceSource = Parameters<typeof createExecutionActions>[0]['workspaceList']
  type SessionId = Parameters<typeof ctx.remote.session.state>[0]['sessionId']
  const workspaceService: { list: WorkspaceSource } | undefined = ctx.get('workspaces')
  const navigation: { openSession(sessionId: SessionId): void } | undefined = ctx.get('uiWorkspace')
  type StatusSource = Parameters<typeof createExecutionActions>[0]['statusSource']
  const statusSource: StatusSource = ctx.get('uiSession.sessionStatus')
  const sessions: { list: NonNullable<Parameters<typeof createExecutionActions>[0]['sessions']> } | undefined = ctx.get('sessions')
  const execution = createExecutionActions({
    workspaceList: workspaceService?.list,
    ...(sessions?.list ? { sessions: sessions.list } : {}),
    ...(statusSource ? { statusSource } : {}),
    async start(input) {
      const operation = JSON.stringify({ name: 'startTaskRun', request: JSON.stringify(input) })
      try { return JSON.parse(await read(api.boardApply(operation))) as TaskRun }
      finally { void retrySync() }
    },
    async readState(sessionId, signal) {
      const operation = JSON.stringify({ name: 'taskRunStatus', request: sessionId })
      signal.throwIfAborted()
      const result = await read(api.boardApply(operation))
      return JSON.parse(result) as Awaited<ReturnType<Parameters<typeof createExecutionActions>[0]['readState']>>
    },
    open(sessionId) {
      if (!navigation) throw new Error('Workspace navigation is unavailable')
      navigation.openSession(sessionId as SessionId)
    },
  })
  ctx.effect(() => execution.dispose, 'auto-todo: task sessions')
  ctx.effect(() => workspace.dispose, 'auto-todo: workspace sync')
  const model: ModelActions = {
    settings: () => read(api.settings()),
    dshModels: () => loadDshModels(
      async () => {
        const catalog = await read(ctx.remote.session.modelCatalog())
        return { ...catalog, groups: catalog.groups.map(group => ({ ...group, models: [...group.models] })) }
      },
      async () => read(api.dshModels()),
    ),
    save: request => read(api.save(request)),
    async memorySettings() {
      return JSON.parse(await read(api.boardApply(JSON.stringify({ name: 'memorySettings' }))))
    },
    async saveMemorySettings(request) {
      return JSON.parse(await read(api.boardApply(JSON.stringify({ name: 'saveMemorySettings', request }))))
    },
    async hindsightStatus() {
      return JSON.parse(await read(api.boardApply(JSON.stringify({ name: 'hindsightStatus' }))))
    },
    models: (request, signal) => read(api.models(request, signal)),
    classify: (task, signal) => read(api.classify(task, signal)),
    async enrich(task, signal) {
      signal.throwIfAborted()
      const result = await read(api.boardApply(JSON.stringify({ name: 'enrichNewTask', request: JSON.stringify(task) })))
      signal.throwIfAborted()
      return JSON.parse(result) as Awaited<ReturnType<ModelActions['enrich']>>
    },
    describeTag: (content, signal) => read(api.describeTag(content, signal)),
  }
  const { activity, dispose, ...tasks } = createTaskActions(store, model, workspace.ensureReady)
  ctx.effect(() => dispose, 'auto-todo: task classification')
  ctx.inject(['uiSession', 'workspaces'], child => {
    const session: { adapter?: { current?: { getSnapshot(): { props: { sessionId?: string } } } } } | undefined = child.get('uiSession')
    const workspaces: { list: WorkspaceSource } | undefined = child.get('workspaces')
    child.effect(() => mountSelectionTask(document, {
      currentSession: () => session?.adapter?.current?.getSnapshot().props.sessionId,
      workspaceFor: sessionId => workspaces?.list?.getSnapshot().items
        .find(item => item.sessionIds?.includes(sessionId))?.workspaceId,
      create: tasks.addSelectionTask,
      copy: key => t(`selection.${key}`),
    }), 'auto-todo: selection task')
  })
  const hooks = { board: store, activity, syncState: status }
  const activateMain = () => workspace.attach(true)
  const activateSidebar = () => workspace.attach(false)
  const now = Date.now
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ actions: store.actions, now, model, tasks, execution, hooks, activate: activateMain, retrySync }),
  }, WorkspaceMain))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 40,
    locale: NS,
    label: () => t('panel'),
  }, AutoTodoIcon))
  const kind = 'auto-todo'
  const id = 'dsh-auto-todo'
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id, kind, title: () => t('panel'),
    guide: [{ id: 'today', order: 45, title: () => t('panel'), description: () => t('sidebar.today'), icon: IconChecklistOutlineRegular }],
  }), 'auto-todo: right sidebar tab')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab', key: id, locale: NS,
    inject: () => ({
      now, actions: { setCompleted: store.actions.setCompleted }, tasks, execution, hooks, activate: activateSidebar, retrySync,
    }),
  }, WorkspaceSidebar))
  ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab.title', key: id, locale: NS,
  }, TodayMustTitle))
}

async function read<T>(result: Promise<RemoteResult<T>>): Promise<T> {
  const settled = await result
  if (!settled.ok) throw settled.error
  return settled.value
}
