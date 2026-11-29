// @vitest-environment jsdom
/** The tasks page registers for the plugin lifetime and leaves with it. */

import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { render } from '@testing-library/react'
import { describe, expect, it, onTestFinished } from 'vitest'
import { BOARD_STORAGE_KEY, captureBoardImport } from '../src/client/board-seed.ts'
import { boardDate, emptyBoard } from '../src/client/board-model.ts'
import { AutoTodoIcon } from '../src/client/AutoTodoIcon.tsx'
import { PANEL_ID, mountBoard, inject } from '../src/client/mount.ts'
import { en, zh } from '../src/client/locales.ts'

describe('auto todo plugin', () => {
  it('initializes a new board empty and preserves a valid legacy board for import', () => {
    localStorage.clear()
    const startFresh = captureBoardImport()
    expect(startFresh(false)).toBeNull()
    expect(JSON.parse(startFresh(true)!)).toEqual(emptyBoard(boardDate()))
    const legacy = JSON.stringify(emptyBoard('2026-11-28'))
    localStorage.setItem(BOARD_STORAGE_KEY, legacy)
    const importLegacy = captureBoardImport()
    expect(importLegacy(false)).toBe(legacy)
    expect(importLegacy(true)).toBe(legacy)
    expect(localStorage.getItem(BOARD_STORAGE_KEY)).toBe(legacy)
    localStorage.clear()
  })

  it('draws the sidebar glyph at the requested size', () => {
    const view = render(<AutoTodoIcon size={24} />)
    expect(view.container.querySelector('svg')?.getAttribute('width')).toBe('24')
  })

  it('registers the main panel and the sidebar entry, then removes both', async () => {
    const ctx = new Context()
    onTestFinished(async () => { await ctx.fiber.dispose() })
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.locale.setLocale('en')
    await ctx.plugin(SlotRegistry).await()
    ctx.provide('remote', { autoTodoModel: {} } as never)
    const registrations = new Set<string>()
    ctx.provide('sidebarRightTabs', {
      register(definition: { kind: string }) {
        registrations.add(definition.kind)
        return () => { registrations.delete(definition.kind) }
      },
    } as never)
    const owner = ctx.slots.register({
      name: 'root',
      children: {
        main: { kind: 'keyed', scope: 'root' },
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
        'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'session' },
      },
    } as never, () => null)
    const fiber = ctx.plugin({ apply: mountBoard, inject })
    await fiber.await()
    const styles = 'style[data-plugin-css="dsh-auto-todo"]'
    expect(document.querySelectorAll(styles)).toHaveLength(1)
    expect(registrations.has('auto-todo')).toBe(true)
    expect(ctx.slots.entries('sidebar.right.pane.tab')).toHaveLength(1)
    expect(ctx.slots.entries('sidebar.right.pane.tab.title')).toHaveLength(1)
    expect(ctx.slots.entries('main').map(entry => entry.options.key)).toEqual([PANEL_ID])
    const panel = ctx.slots.entries('sidebar.panellist')[0]!
    expect(panel.options.id).toBe(PANEL_ID)
    const injected = (ctx.slots.entries('main')[0]!.inject as () => { now: () => number })()
    expect(injected.now()).toBeGreaterThan(0)
    const label = panel.options.label
    expect(typeof label === 'function' ? label() : label).toBe(en.panel)
    ctx.locale.setLocale('zh')
    expect(typeof label === 'function' ? label() : label).toBe(zh.panel)
    await fiber.dispose()
    expect(document.querySelector(styles)).toBeNull()
    expect(ctx.slots.entries('main')).toEqual([])
    expect(ctx.slots.entries('sidebar.panellist')).toEqual([])
    expect(ctx.slots.entries('sidebar.right.pane.tab')).toEqual([])
    expect(ctx.slots.entries('sidebar.right.pane.tab.title')).toEqual([])
    expect(registrations.size).toBe(0)
    owner()
  })
})
