import { describe, expect, it } from 'vitest'
import { selectionTaskPosition } from '../src/client/selection-task.ts'

const rect = (left: number, top: number, width: number, height: number) => ({
  left, top, width, height, right: left + width, bottom: top + height,
}) as DOMRect
const anchor = rect(110, 140, 80, 18)
const native = rect(100, 100, 100, 32)
const bounds = { left: 8, top: 8, right: 350, bottom: 290 }

describe('chat selection task placement', () => {
  it('places new task alongside quote where there is room', () => {
    expect(selectionTaskPosition(anchor, native, 80, 28, bounds)).toEqual({ left: 208, top: 102 })
    expect(selectionTaskPosition(anchor, native, 70, 28, { ...bounds, right: 220 })).toEqual({ left: 22, top: 102 })
  })

  it('places the separate button clear of quote and selection on narrow views', () => {
    expect(selectionTaskPosition(anchor, native, 100, 28, { ...bounds, right: 220 })).toEqual({ left: 100, top: 166 })
    expect(selectionTaskPosition(anchor, native, 100, 28, { ...bounds, right: 220, bottom: 180 })).toEqual({ left: 100, top: 64 })
  })

  it('does not overlap a selection when there is no visible room', () => {
    expect(selectionTaskPosition(anchor, native, 100, 28, { left: 80, top: 90, right: 220, bottom: 180 })).toBeNull()
    expect(selectionTaskPosition(anchor, undefined, 300, 28, { ...bounds, right: 220 })).toBeNull()
  })
})
