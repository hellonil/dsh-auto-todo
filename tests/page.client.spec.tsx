// @vitest-environment jsdom
/** The tasks page commits edits, drag, stats, and inspiration through the board store. */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoTodoPage } from '../src/client/AutoTodoPage.tsx'
import { TodayMust } from '../src/client/TodayMust.tsx'
import { ModelSettings } from '../src/client/ModelSettings.tsx'
import { createBoardStore } from '../src/client/board-store.ts'
import { isTaskCompleted, isoDate } from '../src/client/board-model.ts'
import type { ExecutionActions } from '../src/client/execution-actions.ts'
import { zh, type AutoTodoKey } from '../src/client/locales.ts'
import { loadDshModels, type ModelActions } from '../src/client/model-actions.ts'
import { createTaskActions } from '../src/client/task-actions.ts'

const NOW = new Date(2026, 10, 26, 15, 0, 0).getTime()

function text(key: AutoTodoKey, params?: Record<string, string | number>): string {
  let value: string = zh[key]
  if (params !== undefined) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

function mount(options?: { broken?: boolean; sidebar?: boolean; execution?: ExecutionActions; sessionId?: string;
  memory?: Pick<ModelActions, 'memorySettings' | 'saveMemorySettings' | 'hindsightStatus'> }) {
  localStorage.clear()
  const clock = () => NOW
  const instance = createBoardStore().create('page-spec')
  instance.actions.setViewedDate(isoDate(clock()))
  const settings = {
    mode: 'dsh' as const, endpoint: 'https://api.typesafe.ai/v1', model: 'jev-latest',
    keyConfigured: false, dshProvider: 'deepseek', dshModel: 'fixture',
  }
  const model = {
    settings: vi.fn<ModelActions['settings']>().mockResolvedValue(settings),
    save: vi.fn<ModelActions['save']>().mockResolvedValue(settings),
    models: vi.fn<ModelActions['models']>().mockResolvedValue(['jev-latest']),
    classify: vi.fn<ModelActions['classify']>().mockRejectedValue(new Error('model unavailable')),
    enrich: vi.fn<ModelActions['enrich']>().mockRejectedValue(new Error('model unavailable')),
    describeTag: vi.fn<ModelActions['describeTag']>().mockResolvedValue('生成的说明'),
    ...options?.memory,
  }
  const tasks = createTaskActions(instance, model)
  if (options?.broken) instance.actions.reset = instance.actions.reset
  function View() {
    const [, bump] = useState(0)
    useEffect(() => {
      const refresh = () => { bump(value => value + 1) }
      const cleanupBoard = instance.subscribe(refresh)
      const cleanupActivity = tasks.activity.subscribe(refresh)
      return () => { cleanupBoard(); cleanupActivity(); tasks.dispose() }
    }, [])
    const stored = options?.broken ? { version: 0 } : instance.getSnapshot()
    const useBoard = (() => stored) as never
    const useActivity = (() => tasks.activity.getSnapshot()) as never
    const t = text as never
    return <>
      <AutoTodoPage useBoard={useBoard} useActivity={useActivity} actions={instance.actions} tasks={tasks} model={model} execution={options?.execution} now={clock} t={t} />
      {options?.sidebar && <TodayMust sessionId={options.sessionId} useBoard={useBoard} useActivity={useActivity} actions={instance.actions} tasks={tasks} execution={options.execution} now={clock} t={t} />}
    </>
  }
  const view = render(<View />)
  return { ...view, instance, model }
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left, y: top, left, top, width, height, right: left + width, bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect
}

function change(run: () => void): void {
  act(run)
}

function taskRow(title: string): HTMLElement {
  const row = [...document.querySelectorAll<HTMLElement>('[data-kind="task"]')]
    .find(node => node.textContent?.includes(title) === true)
  if (row === undefined) throw new Error(`missing task ${title}`)
  return row
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  window.innerWidth = 1280
  localStorage.clear()
})

describe('auto todo page', () => {
  it('uses the conversation model catalog before the plugin-specific endpoint', async () => {
    const groups = [{ id: 'custom', name: 'Custom', models: [{ id: 'alt', name: 'Alternate' }] }]
    const fallback = vi.fn(async () => groups)
    expect(await loadDshModels(async () => ({ groups, failures: [new Error('One provider unavailable')] }), fallback)).toEqual(groups)
    expect(await loadDshModels(async () => ({ groups: [], failures: [] }), fallback)).toEqual([])
    expect(fallback).not.toHaveBeenCalled()
    expect(await loadDshModels(() => { throw new Error('Host endpoint unavailable') }, fallback)).toEqual(groups)
    expect(await loadDshModels(async () => ({ groups: [], failures: [new Error('All providers unavailable')] }), fallback)).toEqual(groups)
    expect(fallback).toHaveBeenCalledTimes(2)
  })

  it('saves a DSH model choice and can return to the default', async () => {
    const settings = { mode: 'dsh' as const, endpoint: '', model: '', keyConfigured: false, dshProvider: 'default', dshModel: 'base' }
    const save = vi.fn<ModelActions['save']>().mockImplementation(async update => ({ ...settings, ...update }))
    const model: ModelActions = {
      settings: async () => settings, save, models: async () => [], classify: async () => [], enrich: async task => ({ title: task.title, start: task.start, priority: 'P3' }), describeTag: async () => '',
      dshModels: async () => [{ id: 'custom', name: 'Custom', models: [{ id: 'alt', name: 'Alternate' }] }],
    }
    render(<ModelSettings model={model} t={text as never} />)
    const option = await screen.findByRole<HTMLOptionElement>('option', { name: 'Alternate' })
    const select = screen.getByRole('combobox', { name: text('settings.model') })
    const submit = screen.getByRole('button', { name: text('settings.save') })
    fireEvent.change(select, { target: { value: option.value } })
    fireEvent.click(submit)
    await screen.findByRole('status')
    expect(save).toHaveBeenLastCalledWith({ mode: 'dsh', endpoint: '', model: '', selection: { provider: 'custom', model: 'alt' } })
    fireEvent.change(select, { target: { value: '' } })
    fireEvent.click(submit)
    await screen.findByRole('status')
    expect(save).toHaveBeenLastCalledWith({ mode: 'dsh', endpoint: '', model: '' })
  })

  it('opens independent memory settings and saves both learning and recall with the chosen source', async () => {
    let settings = { enabled: true, source: 'markdown' } as Awaited<ReturnType<NonNullable<ModelActions['memorySettings']>>>
    const memorySettings = vi.fn(async () => settings)
    const saveMemorySettings = vi.fn<NonNullable<ModelActions['saveMemorySettings']>>(async update => (settings = { ...settings, ...update }))
    const { model } = mount({ memory: { memorySettings, saveMemorySettings } })
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    const nav = within(screen.getByRole('navigation', { name: text('nav.settings') }))
    expect(nav.getAllByRole('button').map(button => button.textContent?.trim()))
      .toEqual([text('settings.model'), text('memory.title'), text('tags.settings')])
    await screen.findByRole('combobox', { name: text('settings.route') })
    expect(screen.queryByRole('switch', { name: text('memory.enabled') })).toBeNull()
    expect(memorySettings).not.toHaveBeenCalled()

    const memoryTab = nav.getByRole('button', { name: text('memory.title') })
    fireEvent.click(memoryTab)
    expect(memoryTab.getAttribute('aria-current')).toBe('page')
    const memory = within(screen.getByRole('region', { name: text('memory.title') }))
    expect(memory.getByRole('status').textContent).toBe(text('settings.loading'))
    const enabled = await memory.findByRole('switch', { name: text('memory.enabled'), description: text('memory.help') })
    const source = memory.getByRole('combobox', { name: text('memory.source') })
    const save = memory.getByRole('button', { name: text('settings.save') })
    expect(enabled).toHaveProperty('checked', true)
    expect(source).toHaveProperty('value', 'markdown')
    expect(memory.getByRole('option', { name: text('memory.markdown') })).toHaveProperty('selected', true)
    expect(save).toHaveProperty('disabled', true)
    fireEvent.click(enabled)
    fireEvent.change(source, { target: { value: 'hindsight' } })
    expect(saveMemorySettings).not.toHaveBeenCalled()
    fireEvent.click(nav.getByRole('button', { name: text('settings.model') }))
    fireEvent.click(memoryTab)
    expect(enabled).toHaveProperty('checked', false)
    expect(source).toHaveProperty('value', 'hindsight')
    fireEvent.click(save)
    await memory.findByText(text('settings.saved'))
    expect(saveMemorySettings).toHaveBeenCalledExactlyOnceWith({ enabled: false, source: 'hindsight' })
    expect(model.save).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: text('nav.tasks') }))
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    const reopened = within(screen.getByRole('region', { name: text('memory.title') }))
    expect(await reopened.findByRole('switch', { name: text('memory.enabled') })).toHaveProperty('checked', false)
    expect(reopened.getByRole('combobox', { name: text('memory.source') })).toHaveProperty('value', 'hindsight')
    expect(memorySettings).toHaveBeenCalledTimes(2)
  })

  it('retries a memory load failure and retains the draft after a save failure', async () => {
    const memorySettings = vi.fn<NonNullable<ModelActions['memorySettings']>>()
      .mockRejectedValueOnce(new Error('load failure'))
      .mockResolvedValue({ enabled: true, source: 'markdown' })
    const saveMemorySettings = vi.fn<NonNullable<ModelActions['saveMemorySettings']>>()
      .mockRejectedValueOnce(new Error('save failure'))
      .mockResolvedValue({ enabled: true, source: 'hindsight' })
    mount({ memory: { memorySettings, saveMemorySettings } })
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('memory.title') }))
    const memory = within(screen.getByRole('region', { name: text('memory.title') }))
    expect((await memory.findByRole('alert')).textContent).toBe(text('memory.loadFailed'))
    fireEvent.click(memory.getByRole('button', { name: text('settings.retry') }))
    const source = await memory.findByRole('combobox', { name: text('memory.source') })
    fireEvent.change(source, { target: { value: 'hindsight' } })
    const save = memory.getByRole('button', { name: text('settings.save') })
    fireEvent.click(save)
    expect(memory.getByText(text('settings.saving')).getAttribute('role')).toBe('status')
    expect(save).toHaveProperty('disabled', true)
    expect((await memory.findByRole('alert')).textContent).toBe(text('memory.saveFailed'))
    expect(source).toHaveProperty('value', 'hindsight')
    fireEvent.click(save)
    await memory.findByText(text('settings.saved'))
    expect(saveMemorySettings.mock.calls).toEqual([[{ source: 'hindsight' }], [{ source: 'hindsight' }]])
    expect(memory.queryByRole('alert')).toBeNull()
  })

  it('checks only the saved Hindsight connection and lets the user refresh it', async () => {
    const memorySettings = vi.fn<NonNullable<ModelActions['memorySettings']>>()
      .mockResolvedValue({ enabled: true, source: 'markdown' })
    const saveMemorySettings = vi.fn<NonNullable<ModelActions['saveMemorySettings']>>()
      .mockResolvedValue({ enabled: true, source: 'hindsight', hindsightEndpoint: 'https://hindsight.example.test' })
    const hindsightStatus = vi.fn<NonNullable<ModelActions['hindsightStatus']>>()
      .mockResolvedValueOnce('connected').mockResolvedValueOnce('unauthorized')
    mount({ memory: { memorySettings, saveMemorySettings, hindsightStatus } })
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('memory.title') }))
    const source = await screen.findByRole('combobox', { name: text('memory.source') })
    expect(screen.queryByRole('textbox', { name: text('memory.hindsightEndpoint') })).toBeNull()
    fireEvent.change(source, { target: { value: 'hindsight' } })
    fireEvent.change(screen.getByRole('textbox', { name: text('memory.hindsightEndpoint') }), {
      target: { value: 'https://hindsight.example.test' },
    })
    expect(hindsightStatus).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: text('settings.save') }))
    await screen.findByText(text('memory.hindsight.connected'))
    expect(saveMemorySettings).toHaveBeenCalledExactlyOnceWith({ source: 'hindsight', hindsightEndpoint: 'https://hindsight.example.test' })
    fireEvent.click(screen.getByRole('button', { name: text('memory.hindsightRefresh') }))
    await screen.findByText(text('memory.hindsight.unauthorized'))
    fireEvent.change(source, { target: { value: 'markdown' } })
    expect(screen.queryByRole('status', { name: text('memory.hindsightConnection') })).toBeNull()
  })

  it('shows an unavailable memory panel for legacy actions without the RPCs', async () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('memory.title') }))
    const memory = within(screen.getByRole('region', { name: text('memory.title') }))
    expect(memory.getByText(text('memory.unavailable'))).toBeTruthy()
    expect(memory.queryByRole('button', { name: text('settings.save') })).toBeNull()
    await act(async () => {})
  })

  it('syncs new and checked must-do tasks between the board and sidebar', () => {
    const { instance, model } = mount({ sidebar: true })
    const sidebar = within(screen.getByRole('region', { name: text('sidebar.today') }))
    const mainInput = screen.getAllByRole('textbox', { name: text('add.must') })[0]!
    const sidebarInput = sidebar.getByRole('textbox', { name: text('add.must') })
    fireEvent.change(mainInput, { target: { value: '任务板添加' } })
    fireEvent.keyDown(mainInput, { key: 'Enter' })
    fireEvent.change(sidebarInput, { target: { value: '右侧栏添加' } })
    fireEvent.keyDown(sidebarInput, { key: 'Enter' })
    expect(sidebarInput).toHaveProperty('value', '')
    expect(model.classify).not.toHaveBeenCalled()
    const mustColumn = within(taskRow('任务板添加').closest<HTMLElement>('[data-column-body]')!)
    expect(mustColumn.getAllByRole('checkbox').map(row => row.getAttribute('aria-label'))).toEqual(['右侧栏添加', '任务板添加'])
    const sidebarCheck = sidebar.getByRole('checkbox', { name: '任务板添加' })
    fireEvent.click(sidebarCheck)
    expect(taskRow('任务板添加').querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(taskRow('右侧栏添加').querySelector('[role="checkbox"]')!)
    expect(sidebar.getByRole('checkbox', { name: '右侧栏添加' }).getAttribute('aria-checked')).toBe('true')
    change(() => {
      instance.actions.addTask('optional', '选做任务', '2026-11-26', [], NOW)
      instance.actions.addTask('must', '昨天任务', '2026-11-25', [], NOW)
      instance.actions.setViewedDate('2026-11-25')
    })
    expect(sidebar.getAllByRole('checkbox').map(row => row.getAttribute('aria-label'))).toEqual(['右侧栏添加', '任务板添加'])
  })

  it('shows schedule metadata and keeps the board available while editing in the drawer', () => {
    const { instance } = mount()
    change(() => {
      const id = instance.actions.addTask('must', '每日读摘要', '2026-11-26', [], NOW)
      instance.actions.updateTask(id, { recurrence: 'daily', due: '2026-11-30', time: '13:14', priority: 'P2' })
      instance.actions.addTask('must', '下一项任务', '2026-11-26', [], NOW)
    })
    const row = taskRow('每日读摘要')
    const summary = row.querySelector('.dsh-auto-todo-taskMeta')!
    const attributes = summary.previousElementSibling!
    const primary = attributes.previousElementSibling!
    expect([...summary.parentElement!.children]).toEqual([primary, attributes, summary])
    expect(primary.textContent).toBe('每日读摘要')
    expect(primary.firstElementChild).toHaveProperty('className', 'dsh-auto-todo-taskTitle')
    expect(summary.children).toHaveLength(2)
    expect(summary.firstElementChild?.getAttribute('data-tone')).toBe('idle')
    expect(summary.children[1]?.textContent).toBe(text('edit.defaultWorkspace'))
    expect(attributes.textContent).toContain(text('recurrence.daily'))
    expect(attributes.textContent).toContain('P2')
    expect([...attributes.querySelectorAll('time')].map(time => time.dateTime)).toEqual(['2026-11-26', '13:14', '2026-11-30'])
    const trigger = within(row).getByRole('button', { name: text('details.open', { title: '每日读摘要' }) })
    const nav = screen.getByRole('navigation', { name: text('panel') })
    const boardContent = row.closest('.dsh-auto-todo-boardContent')
    fireEvent.click(trigger)
    const drawer = screen.getByRole('dialog')
    expect(drawer.previousElementSibling).toBe(boardContent)
    expect(drawer.parentElement?.previousElementSibling).toBe(nav.closest('header'))
    expect(screen.getByRole('navigation', { name: text('panel') })).toBe(nav)
    expect(drawer.getAttribute('aria-modal')).toBeNull()
    expect(row.dataset.selected).toBe('true')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(within(drawer).getByRole('heading', { name: '每日读摘要' }))
    const next = screen.getByRole('button', { name: text('details.open', { title: '下一项任务' }) })
    fireEvent.click(next)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(next.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(next)
  })

  it('dismisses the task drawer on outside clicks without blocking the clicked control', () => {
    const { instance } = mount()
    change(() => { instance.actions.addTask('must', '抽屉任务', '2026-11-26', [], NOW) })
    const row = taskRow('抽屉任务')
    fireEvent.pointerDown(row, { button: 0, clientX: 8, clientY: 8 })
    fireEvent.pointerUp(window, { clientX: 8, clientY: 8 })
    fireEvent.click(row, { detail: 1 })
    const drawer = screen.getByRole('dialog')
    const section = within(drawer)
    const input = section.getByRole('textbox', { name: text('edit.name') })
    expect(input).toHaveProperty('readOnly', true)
    expect(section.getByRole('status').textContent).toBe(text('run.idle'))
    act(() => { input.focus() })
    expect(section.getByRole('textbox', { name: text('edit.name') })).toBe(input)
    expect(input).toHaveProperty('readOnly', false)
    expect(document.activeElement).toBe(input)
    fireEvent.change(input, { target: { value: '不保存' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveProperty('value', '抽屉任务')
    act(() => { input.focus() })
    fireEvent.change(input, { target: { value: '更新后的任务' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(section.getByRole('heading', { name: '更新后的任务' })).toBeTruthy()
    expect(instance.getSnapshot().tasks[0]?.title).toBe('更新后的任务')
    expect(screen.getByRole('dialog')).toBe(drawer)
    fireEvent.click(screen.getByRole('button', { name: text('header.next') }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(instance.getSnapshot().viewedDate).toBe('2026-11-27')
  })

  it('edits the priority on the board and reflects it in both task views', () => {
    const { instance } = mount({ sidebar: true })
    change(() => { instance.actions.addTask('must', '选择优先级', '2026-11-26', [], NOW) })
    const sidebar = within(screen.getByRole('region', { name: text('sidebar.today') }))
    expect(sidebar.getByText('P3')).toBeTruthy()
    expect(within(taskRow('选择优先级')).getByText('P3')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text('details.open', { title: '选择优先级' }) }))
    const editor = within(screen.getByRole('dialog'))
    const priority = editor.getByRole('combobox', { name: text('edit.priority') })
    expect(priority).toHaveProperty('value', 'P3')
    fireEvent.change(priority, { target: { value: 'P1' } })
    expect(instance.getSnapshot().tasks[0]?.priority).toBe('P1')
    fireEvent.click(editor.getByText(text('edit.close')))
    expect(sidebar.getByText('P1')).toBeTruthy()
    expect(within(taskRow('选择优先级')).getByText('P1')).toBeTruthy()
  })

  it('shows only the session workspace and default tasks in the sidebar, with status and workspace chips', () => {
    let workspaces = [
      { workspaceId: 'default', title: 'default-workspace', path: '/default', sessionIds: [] as string[] },
      { workspaceId: 'project-a', title: '项目 A', path: '/a', sessionIds: ['current-session'] },
      { workspaceId: 'project-b', title: '项目 B', path: '/b', sessionIds: [] as string[] },
    ]
    const listeners = new Set<() => void>()
    const { instance } = mount({ sidebar: true, sessionId: 'current-session', execution: {
      list: { getSnapshot: () => workspaces, subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      } },
      start: vi.fn(), open: vi.fn(), watch: () => () => {},
    } })
    change(() => {
      for (const [title, workspaceId] of [['默认任务', null], ['显式默认任务', 'default'], ['项目甲任务', 'project-a'], ['项目乙任务', 'project-b']] as const) {
        const id = instance.actions.addTask('must', title, '2026-11-26', [], NOW)
        if (id) instance.actions.updateTask(id, { workspaceId })
      }
    })
    const sidebar = within(screen.getByRole('region', { name: text('sidebar.today') }))
    const titles = () => sidebar.getAllByRole('checkbox').map(box => box.getAttribute('aria-label'))
    expect(titles()).toEqual(expect.arrayContaining(['默认任务', '显式默认任务', '项目甲任务']))
    expect(titles()).toHaveLength(3)
    expect(sidebar.getAllByText(text('edit.defaultWorkspace'))).toHaveLength(2)
    const projectRow = sidebar.getByRole('checkbox', { name: '项目甲任务' }).closest('[data-row]')!
    expect(projectRow.querySelector('.dsh-auto-todo-taskMeta .dsh-auto-todo-taskState')?.getAttribute('data-tone')).toBe('idle')
    expect(projectRow.querySelector('.dsh-auto-todo-taskMeta .dsh-auto-todo-pill')?.textContent).toBe('项目 A')
    expect(taskRow('项目乙任务')).toBeTruthy()

    change(() => {
      workspaces = workspaces.map(item => ({ ...item, sessionIds: item.workspaceId === 'project-b' ? ['current-session'] : [] }))
      for (const listener of listeners) listener()
    })
    expect(titles()).toEqual(expect.arrayContaining(['默认任务', '显式默认任务', '项目乙任务']))
    expect(titles()).toHaveLength(3)
    expect(sidebar.getByText('项目 B')).toBeTruthy()
  })

  it('links the task menu and sidebar to the session for the current occurrence', () => {
    const open = vi.fn<ExecutionActions['open']>()
    const cleanupWatch = vi.fn()
    const watch = vi.fn<ExecutionActions['watch']>((_, publish) => { publish('running'); return cleanupWatch })
    const execution: ExecutionActions = {
      list: { getSnapshot: () => null, subscribe: () => () => {} }, start: vi.fn(), open, watch,
    }
    const { instance, unmount } = mount({ sidebar: true, execution })
    change(() => {
      const id = instance.actions.addTask('must', '关联会话', '2026-11-26', [], NOW)
      instance.store.update(draft => {
        const task = draft.tasks.find(item => item.id === id)!
        task.runs = { '2026-11-26': { requestId: 'request', workspaceId: 'workspace', sessionId: 'session', status: 'submitted' } }
      })
    })
    const sidebar = within(screen.getByRole('region', { name: text('sidebar.today') }))
    expect(sidebar.getByRole('status').textContent).toBe(text('run.running'))
    fireEvent.click(sidebar.getByRole('button', { name: text('run.open') }))
    fireEvent.contextMenu(taskRow('关联会话'), { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('run.open') }))
    expect(open.mock.calls).toEqual([['session'], ['session']])
    expect(watch).toHaveBeenCalledWith('session', expect.any(Function))
    fireEvent.click(within(taskRow('关联会话')).getByRole('button', { name: text('details.open', { title: '关联会话' }) }))
    const drawerStatus = within(screen.getByRole('dialog', { name: '关联会话' })).getByRole('status')
    expect(drawerStatus.textContent).toBe(text('run.running'))
    expect(drawerStatus.querySelector('[data-tone="running"]')).toBeTruthy()
    unmount()
    expect(cleanupWatch).toHaveBeenCalledTimes(3)
  })
  it('executes only after the user selects a workspace and submits the inline form', async () => {
    const workspaces = [{ workspaceId: 'workspace', title: 'Workspace', path: '/workspace' }]
    const start = vi.fn<ExecutionActions['start']>(async ({ requestId }) => ({ requestId, workspaceId: 'workspace', sessionId: 'session', status: 'submitted' }))
    const { instance } = mount({ execution: {
      list: { getSnapshot: () => workspaces, subscribe: () => () => {} }, start, open: vi.fn(), watch: () => () => {},
    } })
    change(() => { instance.actions.addTask('must', '发送进度', '2026-11-26', [], NOW) })
    const row = within(taskRow('发送进度'))
    fireEvent.click(row.getByRole('button', { name: text('run.configure') }))
    const workspacesField = row.getByRole('combobox', { name: text('run.workspace') })
    expect(document.activeElement).toBe(workspacesField)
    const instructions = row.getByRole('textbox', { name: text('run.text') })
    expect(instructions).toHaveProperty('value', '发送进度')
    const execute = row.getByRole('button', { name: text('run.execute') })
    expect(execute).toHaveProperty('disabled', true)
    fireEvent.change(workspacesField, { target: { value: 'workspace' } })
    fireEvent.change(instructions, { target: { value: '  汇总完成的工作  ' } })
    expect(start).not.toHaveBeenCalled()
    fireEvent.click(execute)
    await row.findByRole('button', { name: text('run.open') })
    expect(start).toHaveBeenCalledExactlyOnceWith({ taskId: instance.getSnapshot().tasks[0]!.id, date: '2026-11-26', workspaceId: 'workspace', text: '汇总完成的工作', requestId: expect.any(String) })
    expect(row.queryByRole('textbox', { name: text('run.text') })).toBeNull()
    expect(row.getByRole('checkbox').getAttribute('aria-checked')).toBe('false')
  })


  it('previews the selected session status and dispatches only to that session on submit', async () => {
    const workspaces = [
      { workspaceId: 'workspace', title: 'default-workspace', path: '/workspace', sessionIds: ['first', 'second'] },
      { workspaceId: 'other', title: 'Another workspace', path: '/other', sessionIds: ['other-session'] },
    ]
    const directory = { byId: { first: { title: '工作进展' }, second: { displayTitle: '任务检查' } } }
    const publish = new Map<string, Parameters<ExecutionActions['watch']>[1]>()
    const stop = vi.fn()
    const watch: ExecutionActions['watch'] = (id, listener) => {
      publish.set(id, listener)
      listener(id === 'first' ? 'waiting' : 'running')
      return () => { stop(id) }
    }
    const start = vi.fn<ExecutionActions['start']>(async ({ requestId, sessionId }) => ({
      requestId, workspaceId: 'workspace', sessionId: sessionId!, status: 'submitted',
    }))
    const open = vi.fn()
    const { instance } = mount({ execution: {
      list: { getSnapshot: () => workspaces, subscribe: () => () => {} },
      sessions: { getSnapshot: () => directory, subscribe: () => () => {} },
      start, open, watch,
    } })
    change(() => { instance.actions.addTask('must', '检查执行会话', '2026-11-26', [], NOW) })
    const row = within(taskRow('检查执行会话'))
    fireEvent.click(row.getByRole('button', { name: text('run.configure') }))
    const sessionField = row.getByRole('combobox', { name: text('run.session') })
    const workspaceField = row.getByRole('combobox', { name: text('run.workspace') })
    expect(sessionField).toHaveProperty('value', '')
    expect(row.getByRole('option', { name: text('run.newSession') })).toBeTruthy()
    fireEvent.change(sessionField, { target: { value: 'first' } })
    expect(row.getByRole('option', { name: '工作进展' })).toHaveProperty('selected', true)
    expect(row.getByRole('status').getAttribute('title')).toBe(text('run.waiting'))
    fireEvent.change(sessionField, { target: { value: 'second' } })
    expect(row.getByRole('option', { name: '任务检查' })).toHaveProperty('selected', true)
    expect(stop).toHaveBeenCalledWith('first')
    change(() => { publish.get('first')?.('finished') })
    expect(row.getByRole('status').textContent).toBe(text('run.running'))
    fireEvent.change(workspaceField, { target: { value: 'other' } })
    expect(sessionField).toHaveProperty('value', '')
    expect(row.queryByRole('option', { name: '任务检查' })).toBeNull()
    expect(row.queryByRole('status')).toBeNull()
    fireEvent.change(workspaceField, { target: { value: 'workspace' } })
    expect(sessionField).toHaveProperty('value', '')
    fireEvent.change(sessionField, { target: { value: 'second' } })
    expect(start).not.toHaveBeenCalled()
    fireEvent.click(row.getByRole('button', { name: text('run.execute') }))
    const openButton = await row.findByRole('button', { name: text('run.open') })
    expect(start).toHaveBeenCalledExactlyOnceWith({
      taskId: instance.getSnapshot().tasks[0]!.id, date: '2026-11-26', workspaceId: 'workspace',
      text: '检查执行会话', sessionId: 'second', requestId: expect.any(String),
    })
    change(() => { publish.get('second')?.('finished') })
    expect(row.getByRole('status').getAttribute('title')).toBe(text('run.finished'))
    fireEvent.click(openButton)
    expect(open).toHaveBeenCalledWith('second')
  })

  it('assigns an existing workspace and clears it back to the default', () => {
    const workspaces = [{ workspaceId: 'work', title: '项目工作区', path: '/work' }]
    const { instance } = mount({ execution: {
      list: { getSnapshot: () => workspaces, subscribe: () => () => {} }, start: vi.fn(), open: vi.fn(), watch: () => () => {},
    } })
    change(() => { instance.actions.addTask('must', '检查工作区', '2026-11-26', [], NOW) })
    const row = taskRow('检查工作区')
    fireEvent.click(within(row).getByRole('button', { name: text('details.open', { title: '检查工作区' }) }))
    const select = within(screen.getByRole('dialog')).getByRole('combobox', { name: text('run.workspace') })
    expect(select).toHaveProperty('value', '')
    expect(within(row).getByText(text('edit.defaultWorkspace'))).toBeTruthy()
    fireEvent.change(select, { target: { value: 'work' } })
    expect(instance.getSnapshot().tasks[0]?.workspaceId).toBe('work')
    expect(within(row).getByText('项目工作区')).toBeTruthy()
    fireEvent.change(select, { target: { value: '' } })
    expect(instance.getSnapshot().tasks[0]?.workspaceId).toBeNull()
  })

  it('automatically fills metadata in both views and keeps a failed task', async () => {
    const { instance, model } = mount({ sidebar: true })
    change(() => { instance.actions.saveTag('工作', 'blue', '工作事项') })
    const tag = instance.getSnapshot().tags[0]!
    const sidebar = within(screen.getByRole('region', { name: text('sidebar.today') }))
    fireEvent.click(screen.getByRole('button', { name: text('column.optional') }))
    const mainInput = screen.getByRole('textbox', { name: text('add.optional') })
    const sidebarInput = sidebar.getByRole('textbox', { name: text('add.must') })
    const submit = (input: HTMLElement, title: string) => {
      fireEvent.change(input, { target: { value: title } })
      fireEvent.keyDown(input, { key: 'Enter' })
    }

    model.enrich.mockResolvedValueOnce({ title: '归档工作文档', description: '整理并归档工作文档', start: '2026-11-26', due: '2026-11-28', tagIndexes: [0], workspaceId: 'work', priority: 'P2' })
      .mockResolvedValueOnce({ title: '处理工作邮件', start: '2026-11-26', tagIndexes: [0], priority: 'P4' })
    submit(mainInput, '整理工作文档')
    submit(sidebarInput, '处理工作邮件')
    expect(sidebar.getByRole('status').textContent).toBe(text('status.classifying'))
    expect(within(taskRow('整理工作文档')).getByRole('status').textContent).toBe(text('status.classifying'))
    expect(instance.getSnapshot().tasks).toHaveLength(2)
    expect(model.enrich).toHaveBeenCalledTimes(2)
    expect(model.classify).not.toHaveBeenCalled()
    expect(model.enrich.mock.calls[0]?.[0]).toEqual({
      title: '整理工作文档', notes: [], start: '2026-11-26', column: 'optional',
      assignedTags: [], candidates: [{ name: '工作', description: '工作事项' }],
    })
    await act(async () => {})
    expect(instance.getSnapshot().tasks.map(task => [task.title, task.tagIds, task.due, task.priority, task.workspaceId])).toEqual([
      ['归档工作文档', [tag.id], '2026-11-28', 'P2', 'work'], ['处理工作邮件', [tag.id], null, 'P4', undefined],
    ])
    expect(instance.getSnapshot().tasks[0]?.notes.map(note => note.text)).toEqual(['整理并归档工作文档', '整理工作文档'])

    submit(sidebarInput, '发送项目进度')
    await act(async () => {})
    expect(sidebar.getByRole('status').textContent).toBe(text('status.classifyFailed'))
    expect(instance.getSnapshot().tasks.find(task => task.title === '发送项目进度')?.tagIds).toEqual([])
  })

  it('enriches without tags and preserves changes made before the response', async () => {
    const { instance, model } = mount()
    let complete!: (result: Awaited<ReturnType<ModelActions['enrich']>>) => void
    model.enrich.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
    const input = screen.getByRole('textbox', { name: text('add.must') })
    fireEvent.change(input, { target: { value: '六点处理' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(model.enrich.mock.calls[0]?.[0].candidates).toEqual([])
    const task = instance.getSnapshot().tasks[0]!
    change(() => { instance.actions.updateTask(task.id, { time: '09:00', priority: 'P1' }) })
    await act(async () => { complete({ title: '补全任务', description: '原有说明', start: '2026-11-27', priority: 'P2' }) })
    expect(instance.getSnapshot().tasks[0]).toMatchObject({ time: '09:00', priority: 'P1' })
  })

  it('resets a board the page cannot read', () => {
    const reset = vi.fn()
    const view = mount({ broken: true })
    view.instance.actions.reset = reset as never
    fireEvent.click(screen.getByRole('button', { name: text('board.reset') }))
    expect(reset).toHaveBeenCalledWith('2026-11-26')
  })

  it('adds, completes, filters, edits, and clears a task', async () => {
    vi.useFakeTimers()
    const { instance } = mount()
    const must = screen.getByLabelText(text('add.must'))
    fireEvent.change(must, { target: { value: '  ' } })
    fireEvent.keyDown(must, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(must, { key: 'Enter', isComposing: true })
    fireEvent.change(must, { target: { value: '晚上 8 点写文档' } })
    fireEvent.keyDown(must, { key: 'Enter' })
    await act(async () => { await vi.advanceTimersByTimeAsync(40) })
    expect(taskRow('晚上 8 点写文档')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true')
    fireEvent.pointerDown(taskRow('晚上 8 点写文档'), { button: 0, clientX: 8, clientY: 8 })
    fireEvent.pointerUp(window, { clientX: 8, clientY: 8 })
    fireEvent.change(screen.getByLabelText(text('edit.due')), { target: { value: '2026-11-28' } })
    fireEvent.change(screen.getByLabelText(text('edit.start')), { target: { value: '2026-11-20' } })
    fireEvent.change(screen.getByLabelText(text('edit.time')), { target: { value: '20:00' } })
    fireEvent.change(screen.getByLabelText(text('edit.recurrence')), { target: { value: 'weekday' } })
    const note = screen.getByLabelText(text('note.placeholder'))
    fireEvent.change(note, { target: { value: '人类任务' } })
    fireEvent.keyDown(note, { key: 'Enter' })
    fireEvent.click(screen.getByText(text('edit.close')))
    expect(instance.getSnapshot().tasks[0]?.recurrence).toBe('weekday')
    fireEvent.click(screen.getAllByRole('button', { name: text('header.clear') })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: text('clear.confirm') }).at(-1)!)
    expect(instance.getSnapshot().tasks[0]?.skippedDates).toContain('2026-11-26')
  })

  it.each([false, true])('syncs from the selected source when target has a completed task: %s', hasCompletedTask => {
    const { instance } = mount()
    change(() => {
      instance.actions.addTask('must', '昨天的', '2026-11-25', [], NOW)
      instance.actions.addTask('must', '前天的', '2026-11-24', [], NOW)
      instance.actions.addTask('must', '已完成的', '2026-11-23', [], NOW)
      instance.actions.setCompleted(instance.getSnapshot().tasks[2]!.id, '2026-11-23', true)
      if (hasCompletedTask) {
        instance.actions.addTask('optional', '今天的', '2026-11-26', [], NOW)
        instance.actions.setCompleted(instance.getSnapshot().tasks[3]!.id, '2026-11-26', true)
      }
    })
    const openSync = () => {
      fireEvent.click(screen.getByRole('button', { name: text('header.sync') }))
      return within(screen.getByRole('dialog', { name: text('sync.title') }))
    }
    let dialog = openSync()
    const source = dialog.getByRole('button', { name: /来源日期.*2026\/11\/25/ })
    expect(source.getAttribute('aria-expanded')).toBe('false')
    expect(dialog.queryByRole('list')).toBeNull()
    expect(dialog.getByRole('status').textContent).toContain('2026/11/25')
    expect(dialog.getByRole('button', { name: text('sync.confirm') })).toHaveProperty('disabled', false)
    fireEvent.click(source)
    const options = within(dialog.getByRole('list')).getAllByRole('button')
    expect(options.map(option => option.textContent?.slice(0, 10))).toEqual(['2026/11/25', '2026/11/24'])
    fireEvent.click(options[1]!)
    expect(dialog.queryByRole('list')).toBeNull()
    expect(source.textContent).toContain('2026/11/24')
    expect(document.activeElement).toBe(source)
    fireEvent.click(dialog.getByRole('button', { name: text('sync.confirm') }))
    expect(instance.getSnapshot().tasks[1]?.extraDates).toContain('2026-11-26')
    expect(instance.getSnapshot().tasks[0]?.extraDates).toEqual([])
    dialog = openSync()
    expect(dialog.getByRole('button', { name: /来源日期.*2026\/11\/25/ }).getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(dialog.getByRole('button', { name: text('sync.confirm') }))
    expect(instance.getSnapshot().tasks[0]?.extraDates).toContain('2026-11-26')
    expect(instance.getSnapshot().tasks[2]?.extraDates).toEqual([])
    if (hasCompletedTask) expect(isTaskCompleted(instance.getSnapshot().tasks[3]!, '2026-11-26')).toBe(true)
  })

  it('shows an empty source picker when only the viewed date has unfinished tasks', () => {
    const { instance } = mount()
    change(() => { instance.actions.addTask('must', '今天的', '2026-11-26', [], NOW) })
    fireEvent.click(screen.getByRole('button', { name: text('header.sync') }))
    const dialog = within(screen.getByRole('dialog', { name: text('sync.title') }))
    expect(dialog.getByRole('button', { name: /来源日期.*没有可用/ })).toHaveProperty('disabled', true)
    expect(dialog.getByRole('button', { name: text('sync.confirm') })).toHaveProperty('disabled', true)
    expect(dialog.queryByRole('list')).toBeNull()
  })

  it('pins and edits tags, then filters the column', async () => {
    vi.useFakeTimers()
    const { instance } = mount()
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('tags.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('tags.add') }))
    fireEvent.change(screen.getByLabelText(text('tags.name')), { target: { value: '工作' } })
    fireEvent.change(screen.getByLabelText(text('tags.description')), { target: { value: '白天' } })
    fireEvent.click(screen.getByRole('button', { name: text('tags.color.green') }))
    fireEvent.click(screen.getByRole('button', { name: text('settings.save') }))
    fireEvent.click(screen.getByRole('button', { name: text('nav.tasks') }))
    const tagId = instance.getSnapshot().tags[0]!.id
    change(() => {
      instance.actions.addTask('must', '带标签', '2026-11-26', [tagId], NOW)
      instance.actions.addTask('optional', '裸的', '2026-11-26', [], NOW)
    })
    fireEvent.click(screen.getByRole('button', { name: text('pin.pin') }))
    expect(instance.getSnapshot().tags[0]?.pinned).toBe(true)
    const tagBar = within(document.querySelector<HTMLElement>('.dsh-auto-todo-tags')!)
    fireEvent.click(tagBar.getByText('工作'))
    await act(async () => { await vi.advanceTimersByTimeAsync(220) })
    expect(taskRow('带标签')).toBeTruthy()
    expect(document.body.textContent).not.toContain('裸的')
    fireEvent.doubleClick(tagBar.getByText('工作'))
    expect(screen.getByRole('dialog', { name: text('tags.edit') })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text('tags.delete') }))
    expect(instance.getSnapshot().tags).toEqual([])
  })

  it('classifies into existing tags on demand and keeps the original tags and column', async () => {
    const { instance, model } = mount()
    model.classify.mockResolvedValueOnce([0, 2])
    fireEvent.click(screen.getByRole('button', { name: text('column.optional') }))
    const input = screen.getByLabelText(text('add.optional'))
    fireEvent.change(input, { target: { value: '1. 选做 写，核对' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(model.classify).not.toHaveBeenCalled()
    const id = instance.getSnapshot().tasks[0]!.id
    change(() => {
      instance.actions.saveTag('工作', 'blue', '工作相关')
      instance.actions.toggleTaskTag(id, instance.getSnapshot().tags[0]!.id)
      instance.actions.saveTag('收尾', 'red', '需按期交付')
      instance.actions.saveTag('采购', 'green', '')
      instance.actions.saveTag('文档', 'white', '写作与核对')
      instance.actions.addNote(id, '今天截止')
    })
    await act(async () => {})
    fireEvent.contextMenu(taskRow('选做 写'), { clientX: 4, clientY: 4 })
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([text('menu.edit'), text('menu.classify')])
    expect(screen.queryByLabelText(text('composer.placeholder'))).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.classify') }))
    await act(async () => {})
    expect(model.classify).toHaveBeenCalledWith({
      title: '1. 选做 写，核对',
      notes: ['今天截止'],
      assignedTags: [{ name: '工作', description: '工作相关' }],
      candidates: [
        { name: '收尾', description: '需按期交付' },
        { name: '采购', description: '' },
        { name: '文档', description: '写作与核对' },
      ],
    }, expect.any(AbortSignal))
    const saved = instance.getSnapshot()
    expect(saved.tasks[0]?.tagIds).toEqual([saved.tags[0]!.id, saved.tags[1]!.id, saved.tags[3]!.id])
    expect(saved.tasks[0]?.column).toBe('optional')
    fireEvent.contextMenu(taskRow('选做 写'), { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.edit') }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('drags a row onto another to form a group, then renames and dissolves it', async () => {
    vi.useFakeTimers()
    const { instance } = mount()
    change(() => {
      instance.actions.addTask('must', '甲', '2026-11-26', [], NOW)
      instance.actions.addTask('must', '乙', '2026-11-26', [], NOW)
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rectFor(this: Element) {
      const node = this as HTMLElement
      if (node.dataset.id === instance.getSnapshot().tasks[0]?.id) return rect(0, 0, 200, 40)
      if (node.dataset.id === instance.getSnapshot().tasks[1]?.id) return rect(0, 40, 200, 40)
      if (node.dataset.column === 'must') return rect(0, 0, 200, 240)
      return rect(0, 0, 0, 0)
    })
    const first = instance.getSnapshot().tasks[0]!.id
    fireEvent.pointerDown(taskRow('甲'), { button: 0, clientX: 20, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 60 })
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 60 })
    expect(instance.getSnapshot().groups).toHaveLength(1)
    fireEvent.doubleClick(screen.getByText(text('group.untitled')))
    const name = screen.getByLabelText(text('group.untitled'))
    fireEvent.change(name, { target: { value: '一组' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(instance.getSnapshot().groups[0]?.title).toBe('一组')
    fireEvent.contextMenu(screen.getByText('一组'))
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.dissolve') }))
    expect(instance.getSnapshot().groups).toEqual([])
    expect(instance.getSnapshot().tasks.some(task => task.id === first)).toBe(true)
  })

  it('renders an existing human-task note without adding a note control', () => {
    const { instance } = mount()
    change(() => {
      instance.actions.addTask('must', '处理笔记', '2026-11-26', [], NOW)
      instance.actions.addNote(instance.getSnapshot().tasks[0]!.id, '人类任务\n已有备注')
    })
    const row = taskRow('处理笔记')
    const checkbox = within(row).getByRole('checkbox', { name: '处理笔记' })
    const title = within(row).getByRole('button', { name: text('details.open', { title: '处理笔记' }) })
    expect(Array.from(row.querySelectorAll('button'))).toEqual([checkbox, title])
    expect(checkbox.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(checkbox)
    expect(checkbox.getAttribute('aria-checked')).toBe('true')
    expect(instance.getSnapshot().tasks[0]?.completedDates).toContain('2026-11-26')
    fireEvent.click(checkbox)
    expect(checkbox.getAttribute('aria-checked')).toBe('false')
    expect(instance.getSnapshot().tasks[0]?.completedDates).not.toContain('2026-11-26')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.contextMenu(row, { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.edit') }))
    expect(within(screen.getByRole('dialog')).getByText(/已有备注/)).toBeTruthy()
  })

  it('keeps ordinary notes visible without rendering the legacy details and progress fields', () => {
    const { instance } = mount()
    change(() => { instance.actions.addTask('must', '交付', '2026-11-26', [], NOW) })
    const id = instance.getSnapshot().tasks[0]!.id
    const details = { background: '项目背景', nextStep: '请求审核', acceptanceCriteria: '审核通过', blockedReason: '等待权限' }
    change(() => {
      instance.actions.addNote(id, '已有说明')
      instance.actions.updateTask(id, { details, progressEntry: '已请求审核' })
    })
    const row = within(taskRow('交付'))
    fireEvent.click(row.getByRole('button', { name: text('details.open', { title: '交付' }) }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('已有说明')).toBeTruthy()
    for (const key of ['details.background', 'details.nextStep', 'details.acceptanceCriteria', 'details.blockedReason', 'progress.entry'] as const) {
      expect(dialog.queryByLabelText(text(key))).toBeNull()
    }
    expect(dialog.queryByText(text('progress.title'))).toBeNull()
    expect(instance.getSnapshot().tasks[0]).toMatchObject({ details, progress: [{ text: '已请求审核' }] })
  })

  it('copies an AI note from the task row', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    vi.useFakeTimers()
    const { instance } = mount()
    change(() => {
      instance.actions.addTask('must', '交给模型', '2026-11-26', [], NOW)
      instance.actions.addNote(instance.getSnapshot().tasks[0]!.id, 'AI任务\n请总结')
    })
    fireEvent.click(screen.getByRole('button', { name: text('copy.copy') }))
    expect(writeText).toHaveBeenCalledWith('请总结')
    await act(async () => { await vi.advanceTimersByTimeAsync(1200) })
    expect(screen.queryByRole('button', { name: text('nav.inspiration') })).toBeNull()
    expect(screen.queryByText(text('insight.ideas.module'))).toBeNull()
    expect(screen.queryByRole('button', { name: text('edit.inspire') })).toBeNull()
  })

  it('shows stats, heatmap bands, and the narrow layout', () => {
    const { instance } = mount()
    change(() => {
      instance.actions.addTask('must', '统计', '2026-11-22', [], NOW)
      const id = instance.getSnapshot().tasks[0]!.id
      instance.actions.updateTask(id, { due: '2026-11-27' })
      instance.actions.setCompleted(id, '2026-11-23', true)
      instance.actions.setCompleted(id, '2026-11-24', true)
    })
    fireEvent.click(screen.getByRole('button', { name: text('nav.stats') }))
    expect(screen.getByText(text('insights.title'))).toBeTruthy()
    const cell = document.querySelector('[data-band="high"]') ?? document.querySelector('[data-heat-cell]')
    expect(cell).toBeTruthy()
    fireEvent.focus(cell!)
    expect(screen.getByRole('tooltip')).toBeTruthy()
    fireEvent.scroll(window)
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text('heatmap.earlier') }))
    fireEvent.click(screen.getByRole('button', { name: text('heatmap.later') }))
    act(() => { window.innerWidth = 800; window.dispatchEvent(new Event('resize')) })
    expect(document.querySelector('nav')?.parentElement?.parentElement?.parentElement?.className ?? '').toMatch(/narrow/)
  })

  it('walks date controls, notes, sync choices, resize, and a rejected copy', async () => {
    const writeText = vi.fn(async () => { throw new Error('denied') })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const { instance } = mount()
    fireEvent.click(screen.getByRole('button', { name: text('header.previous') }))
    fireEvent.click(screen.getByRole('button', { name: text('header.next') }))
    fireEvent.click(screen.getByRole('button', { name: text('header.today') }))
    change(() => {
      instance.actions.addTask('must', '说明很长', '2026-11-26', [], NOW)
      const id = instance.getSnapshot().tasks[0]!.id
      instance.actions.addNote(id, 'AI任务\n正文')
      instance.actions.addNote(id, `${'字'.repeat(150)}\n第二行`)
      instance.actions.saveTag('工作', 'blue', '')
      instance.actions.toggleTaskTag(id, instance.getSnapshot().tags[0]!.id)
      instance.actions.addTask('must', '前天', '2026-11-24', [], NOW)
    })
    fireEvent.contextMenu(taskRow('说明很长').querySelector('[data-no-drag]')!, { clientX: 1, clientY: 1 })
    fireEvent.pointerDown(taskRow('说明很长'), { button: 2, clientX: 1, clientY: 1 })
    fireEvent.pointerDown(taskRow('说明很长'), { button: 0, clientX: 3, clientY: 3 })
    fireEvent.pointerUp(window, { clientX: 3, clientY: 3 })
    const due = screen.getByLabelText(text('edit.due')) as HTMLInputElement
    fireEvent.change(due, { target: { value: '2026-11-28' } })
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(due, '')
    fireEvent.change(due)
    expect(instance.getSnapshot().tasks.find(task => task.title === '说明很长')!.due).toBeNull()
    fireEvent.change(due, { target: { value: '2026-11-28' } })
    fireEvent.click(screen.getByRole('button', { name: text('edit.clearDue') }))
    const tags = within(screen.getByRole('region', { name: text('tags.settings') }))
    expect(tags.getByRole('heading', { name: text('tags.settings'), exact: true })).toBeTruthy()
    const workTag = tags.getByRole('button', { name: '工作' })
    expect(workTag.closest('details')).toBeNull()
    expect(workTag.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(workTag)
    expect(workTag.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: text('note.expand') }))
    fireEvent.click(screen.getByRole('button', { name: text('note.collapse') }))
    fireEvent.click(screen.getByRole('button', { name: /第二行/ }))
    const noteEditor = [...document.querySelectorAll('textarea')].find(node => (node as HTMLTextAreaElement).value.includes('第二行'))!
    fireEvent.change(noteEditor, { target: { value: '改过的说明' } })
    fireEvent.keyDown(noteEditor, { key: 'Enter' })
    const edited = screen.getByRole('button', { name: '改过的说明' }).closest('article')!
    fireEvent.click(edited.querySelectorAll('button')[1]!)
    fireEvent.click(screen.getByRole('button', { name: text('copy.copy') }))
    await vi.waitFor(() => { expect(writeText).toHaveBeenCalled() })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text('header.sync') }))
    fireEvent.click(screen.getByRole('button', { name: /来源日期.*2026\/11\/24/ }))
    const source = screen.getByRole('button', { name: /1 条未完成/ })
    fireEvent.keyDown(source, { key: 'Escape' })
    expect(screen.queryByRole('list')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text('edit.close') }))
    fireEvent.pointerDown(taskRow('说明很长'), { button: 0, clientX: 4, clientY: 4 })
    fireEvent.pointerUp(window, { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getAllByRole('button', { name: text('edit.delete') }).at(-1)!)
    const handle = screen.getByRole('separator', { name: text('nav.tasks') })
    fireEvent.pointerDown(handle, { clientY: 10 })
    fireEvent.pointerMove(window, { clientY: 80 })
    fireEvent.pointerUp(window)
    expect(instance.getSnapshot().listHeight).toBeGreaterThan(80)
    fireEvent.click(screen.getByRole('button', { name: text('nav.stats') }))
    const cell = document.querySelector('[data-heat-cell]')!
    fireEvent.mouseEnter(cell)
    fireEvent.mouseLeave(cell)
    fireEvent.focus(cell)
    fireEvent.blur(cell)
    expect(screen.queryByRole('button', { name: text('nav.inspiration') })).toBeNull()
    expect(screen.getByRole('button', { name: text('nav.stats') })).toBeTruthy()
  })

  it('moves tasks both ways between stacked modules, including into a closed inbox', () => {
    const { instance } = mount()
    change(() => { instance.actions.addTask('must', '移动任务', '2026-11-26', [], NOW) })
    const today = screen.getByRole('region', { name: text('column.must') })
    const inbox = screen.getByRole('region', { name: text('column.optional') })
    const toggle = within(inbox).getByRole('button', { name: text('column.optional') })
    expect(today.nextElementSibling).toBe(inbox)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(within(inbox).queryByRole('textbox')).toBeNull()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === today) return rect(0, 0, 200, 100)
      if (this === inbox) return rect(0, 110, 200, 80)
      return rect(0, 0, 0, 0)
    })
    fireEvent.pointerDown(taskRow('移动任务'), { button: 0, clientX: 20, clientY: 60 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 130 })
    expect(inbox.getAttribute('data-drop-active')).toBe('true')
    fireEvent.pointerUp(window, { clientX: 20, clientY: 130 })
    expect(instance.getSnapshot().tasks[0]!.column).toBe('optional')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    fireEvent.pointerDown(taskRow('移动任务'), { button: 0, clientX: 20, clientY: 165 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 30 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 30 })
    expect(instance.getSnapshot().tasks[0]!.column).toBe('must')
    expect(today.contains(taskRow('移动任务'))).toBe(true)
  })

  it('reorders rows, joins a group, and closes dialogs from the chrome', async () => {
    vi.useFakeTimers()
    window.innerWidth = 0
    const { instance } = mount()
    window.dispatchEvent(new Event('resize'))
    window.innerWidth = 1280
    window.dispatchEvent(new Event('resize'))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => undefined) } })
    fireEvent.click(screen.getByRole('button', { name: text('nav.stats') }))
    fireEvent.click(screen.getByRole('button', { name: text('nav.tasks') }))
    change(() => {
      instance.actions.addTask('must', '甲', '2026-11-26', [], NOW)
      instance.actions.addTask('must', '乙', '2026-11-26', [], NOW)
      instance.actions.addTask('must', '丙', '2026-11-26', [], NOW)
      instance.actions.addTask('optional', '丁', '2026-11-26', [], NOW)
    })
    const ids = () => instance.getSnapshot().tasks.map(task => task.id)
    const [first, second, third, side] = ids()
    const rectFor = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rectFor(this: Element) {
      const node = this as HTMLElement
      if (node.dataset.id === first) return rect(0, 0, 200, 40)
      if (node.dataset.id === second) return rect(0, 40, 200, 40)
      if (node.dataset.id === third) return rect(0, 80, 200, 40)
      if (node.dataset.id === side) return rect(300, 0, 200, 40)
      if (node.dataset.column === 'must') return rect(0, 0, 200, 400)
      if (node.dataset.column === 'optional') return rect(300, 0, 200, 400)
      return rect(0, 0, 0, 0)
    })
    fireEvent.pointerDown(taskRow('丙'), { button: 2, clientX: 20, clientY: 90 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 90 })
    fireEvent.pointerDown(taskRow('丙').querySelector('[data-no-drag]')!, { button: 0, clientX: 2, clientY: 2 })
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 90 })
    fireEvent.pointerMove(window, { clientX: 21, clientY: 90 })
    fireEvent.pointerUp(window, { clientX: 21, clientY: 90 })
    fireEvent.click(screen.getByText(text('edit.close')))
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 90 })
    fireEvent.pointerMove(window, { clientX: -40, clientY: -40 })
    fireEvent.pointerUp(window, { clientX: -40, clientY: -40 })
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 90 })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 4 })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 75 })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 60 })
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 60 })
    fireEvent.pointerMove(window, { clientX: 30, clientY: 4 })
    fireEvent.pointerUp(window, { clientX: 30, clientY: 4 })
    expect(instance.getSnapshot().groups).toEqual([])
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 90 })
    fireEvent.pointerMove(window, { clientX: 320, clientY: 4 })
    fireEvent.pointerMove(window, { clientX: 320, clientY: 200 })
    fireEvent.pointerUp(window, { clientX: 320, clientY: 200 })
    fireEvent.click(screen.getByRole('button', { name: text('column.optional') }))
    change(() => {
      instance.actions.applyDrop({ kind: 'task', id: first! }, { kind: 'pair', taskId: second! })
      instance.actions.addNote(second!, 'AI任务\n正文')
      instance.actions.addNote(third!, 'AI任务\n另一段')
    })
    rectFor.mockImplementation(function grouped(this: Element) {
      const node = this as HTMLElement
      if (node.dataset.kind === 'group') return rect(0, 0, 200, 200)
      if (node.dataset.id === first) return rect(0, 80, 200, 30)
      if (node.dataset.id === second) return rect(0, 120, 200, 20)
      if (node.dataset.id === third) return rect(0, 210, 200, 40)
      if (node.dataset.column === 'must') return rect(0, 0, 220, 400)
      if (node.dataset.column === 'optional') return rect(300, 0, 200, 400)
      return rect(0, 0, 0, 0)
    })
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 220 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 190 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 70 })
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 70 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 70 })
    expect(instance.getSnapshot().tasks.find(task => task.id === third)?.groupId).toBeTruthy()
    fireEvent.pointerDown(taskRow('丙'), { button: 0, clientX: 20, clientY: 220 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 85 })
    fireEvent.pointerMove(window, { clientX: 20, clientY: 108 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 108 })
    fireEvent.contextMenu(taskRow('乙'), { clientX: 8, clientY: 8 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.edit') }))
    fireEvent.click(screen.getByText(text('edit.close')))
    fireEvent.click(screen.getAllByRole('button', { name: text('copy.copy') })[0]!)
    await act(async () => { await Promise.resolve() })
    fireEvent.click(screen.getAllByRole('button', { name: text('copy.copy') })[0]!)
    await act(async () => { await Promise.resolve() })
    await act(async () => { await vi.advanceTimersByTimeAsync(1200) })
    fireEvent.click(taskRow('甲').querySelector('[role="checkbox"]')!)
    const frame = document.querySelector<HTMLElement>('[data-kind="group"]')!
    fireEvent.pointerDown(frame, { button: 0, clientX: 20, clientY: 10 })
    fireEvent.pointerUp(window, { clientX: 20, clientY: 10 })
    fireEvent.pointerDown(frame, { button: 0, clientX: 20, clientY: 10 })
    fireEvent.pointerMove(window, { clientX: 40, clientY: 300 })
    fireEvent.pointerUp(window, { clientX: 40, clientY: 300 })
    fireEvent.doubleClick(screen.getByText(text('group.untitled')))
    fireEvent.keyDown(screen.getByLabelText(text('group.untitled')), { key: 'Escape' })
    change(() => {
      instance.actions.addTask('must', '一行', '2026-11-26', [], NOW)
      instance.actions.addTask('must', '两行', '2026-11-26', [], NOW)
    })
    expect(taskRow('一行')).toBeTruthy()
    expect(taskRow('两行')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text('header.clear') }))
    fireEvent.click(screen.getByRole('button', { name: text('edit.close') }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: text('nav.settings') }))
    fireEvent.click(screen.getByRole('button', { name: text('tags.settings') }))
    expect(screen.getByText(text('tags.empty'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text('nav.tasks') }))
    const must = screen.getByLabelText(text('add.must'))
    fireEvent.change(must, { target: { value: '开会' } })
    fireEvent.keyDown(must, { key: 'Enter' })
    await act(async () => {})
    fireEvent.contextMenu(taskRow('开会'), { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.classify') }))
    await act(async () => { await vi.advanceTimersByTimeAsync(40) })
    expect(screen.getByText(text('status.classifyNoTags'))).toBeTruthy()
    fireEvent.keyDown(must, { key: 'Enter' })
    fireEvent.contextMenu(taskRow('开会'), { clientX: 4, clientY: 4 })
    fireEvent.keyDown(document, { key: 'Escape' })
    change(() => {
      instance.actions.saveTag('工作', 'blue', '说明')
      instance.actions.saveTag('卡住', 'red', '')
      instance.actions.saveTag('生活', '#F79410', '浅色')
      instance.actions.saveTag('工程', '#1784FC', '')
      instance.actions.saveTag('灰', 'gray', '')
      for (const name of ['生活', '工程', '灰']) {
        const tag = instance.getSnapshot().tags.find(item => item.name === name)!
        instance.actions.togglePin(tag.id)
      }
      const tags = instance.getSnapshot().tags
      instance.actions.toggleTaskTag(instance.getSnapshot().tasks[0]!.id, tags[0]!.id)
      const meeting = instance.getSnapshot().tasks.find(task => task.title === '开会')!
      const life = tags.find(tag => tag.name === '生活')!
      instance.actions.toggleTaskTag(meeting.id, life.id)
      const stalled = instance.getSnapshot().tasks.find(task => task.title === '两行')!
      instance.actions.toggleTaskTag(stalled.id, tags[1]!.id)
      instance.actions.updateTask(instance.getSnapshot().tasks[0]!.id, { recurrence: 'daily' })
      const other = instance.getSnapshot().tasks.find(task => task.title === '乙')!
      instance.actions.updateTask(other.id, { recurrence: 'weekday', due: '2026-11-28' })
      instance.actions.setCompleted(instance.getSnapshot().tasks[0]!.id, '2026-11-26', true)
      instance.actions.addTask('must', '上周', '2026-11-16', [], NOW)
      const lastWeek = instance.getSnapshot().tasks.find(task => task.title === '上周')!
      instance.actions.updateTask(lastWeek.id, { due: '2026-11-16' })
      instance.actions.setCompleted(lastWeek.id, '2026-11-16', true)
      instance.actions.addTask('must', '一半甲', '2026-11-20', [], NOW)
      instance.actions.addTask('must', '一半乙', '2026-11-20', [], NOW)
      const half = instance.getSnapshot().tasks.find(task => task.title === '一半甲')!
      instance.actions.updateTask(half.id, { due: '2026-11-20' })
      instance.actions.updateTask(instance.getSnapshot().tasks.find(task => task.title === '一半乙')!.id, { due: '2026-11-20' })
      instance.actions.setCompleted(half.id, '2026-11-20', true)
      instance.actions.moveToInspiration(instance.getSnapshot().tasks.find(task => task.title === '一行')!.id, 0)
    })
    expect(taskRow('开会').querySelector('.dsh-auto-todo-taskTag[style]')?.getAttribute('style') ?? '').toMatch(/F79410|247,\s*148,\s*16/i)
    const tagBar = within(document.querySelector<HTMLElement>('.dsh-auto-todo-tags')!)
    fireEvent.click(tagBar.getByText('工作'))
    await act(async () => { await vi.advanceTimersByTimeAsync(220) })
    fireEvent.click(tagBar.getByText('工作'))
    await act(async () => { await vi.advanceTimersByTimeAsync(220) })
    fireEvent.doubleClick(tagBar.getByText('工作'))
    await act(async () => { await vi.advanceTimersByTimeAsync(220) })
    const dialog = screen.getByRole('dialog', { name: text('tags.edit') })
    expect(screen.getByLabelText(text('tags.description'))).toHaveProperty('value', '说明')
    fireEvent.click(dialog.querySelector('button[aria-label="关闭"]')!)
    fireEvent.pointerDown(taskRow('乙'), { button: 0, clientX: 4, clientY: 4 })
    fireEvent.pointerUp(window, { clientX: 4, clientY: 4 })
    const note = screen.getAllByRole('button', { name: /正文/ }).find(button => button.textContent?.includes('AI任务'))!
    const fresh = screen.getByRole('dialog').querySelector('textarea')!
    fireEvent.click(note)
    fireEvent.keyDown(fresh, { key: 'Enter' })
    fireEvent.keyDown(fresh, { key: 'Escape' })
    fireEvent.pointerDown(taskRow('乙'), { button: 0, clientX: 8, clientY: 8 })
    fireEvent.pointerUp(window, { clientX: 8, clientY: 8 })
    fireEvent.click(screen.getAllByRole('button', { name: /正文/ }).find(button => button.textContent?.includes('AI任务'))!)
    const editor = [...document.querySelectorAll('textarea')].find(node => (node as HTMLTextAreaElement).value.includes('正文'))!
    fireEvent.keyDown(editor, { key: 'Escape' })
    change(() => {
      const plain = instance.getSnapshot().tasks.find(task => task.title === '开会')!
      instance.actions.setCompleted(plain.id, '2026-11-26', true)
      instance.actions.addTask('must', '1.', '2026-11-26', [], NOW)
    })
    fireEvent.contextMenu(taskRow('1.'), { clientX: 4, clientY: 4 })
    fireEvent.click(screen.getByRole('menuitem', { name: text('menu.classify') }))
    await act(async () => { await vi.advanceTimersByTimeAsync(40) })
    window.innerHeight = 0
    const separator = screen.getByRole('separator', { name: text('nav.tasks') })
    fireEvent.pointerDown(separator, { clientY: 10 })
    fireEvent.pointerMove(window, { clientY: 40 })
    fireEvent.pointerUp(window)
    window.innerHeight = 800
    fireEvent.click(screen.getByRole('button', { name: text('nav.stats') }))
    for (const cell of document.querySelectorAll('[data-heat-cell]')) fireEvent.mouseEnter(cell)
    rectFor.mockRestore()
  })
})
