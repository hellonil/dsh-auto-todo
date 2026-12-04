// @vitest-environment jsdom
import { expect, it, onTestFinished, vi } from 'vitest'
import { mountSelectionTask } from '../src/client/selection-task.ts'

function setup() {
  const frame = new Map<number, FrameRequestCallback>()
  let nextFrame = 0
  const request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    frame.set(++nextFrame, callback)
    return nextFrame
  })
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frame.delete(id) })
  const flushFrame = () => {
    const callbacks = [...frame.values()]
    frame.clear()
    for (const callback of callbacks) callback(0)
  }
  const flow = document.createElement('div')
  flow.setAttribute('data-chat-flow', '')
  flow.innerHTML = '<p data-text-interaction-source>选中的任务</p><div data-text-interaction-surface><button>引用文本</button></div>'
  document.body.append(flow)
  flow.getBoundingClientRect = () => new DOMRect(8, 8, 300, 400)
  const quote = flow.querySelector('button')!
  quote.getBoundingClientRect = () => new DOMRect(100, 100, 80, 28)
  // Like the host, dismiss the quote toolbar from a document capture listener.
  const dismissQuote = () => quote.parentElement!.setAttribute('aria-hidden', 'true')
  document.addEventListener('pointerdown', dismissQuote, true)
  const selection = document.getSelection()!
  const range = document.createRange()
  range.selectNodeContents(flow.querySelector('p')!)
  selection.addRange(range)
  const readRange = vi.spyOn(selection, 'getRangeAt').mockImplementation(() => Object.assign(range, {
    getClientRects: () => [new DOMRect(100, 140, 70, 18)],
  }))
  const create = vi.fn(async () => 'task')
  const unmount = mountSelectionTask(document, {
    currentSession: () => 'session', workspaceFor: () => 'workspace', create, copy: key => key,
  })
  const button = document.querySelector<HTMLButtonElement>('.dsh-auto-todo-selection-button')!
  button.getBoundingClientRect = () => new DOMRect(0, 0, 80, 28)
  const dialog = document.querySelector('dialog')!
  // jsdom does not implement the native dialog methods.
  dialog.showModal ??= () => { dialog.open = true }
  dialog.close ??= () => { dialog.open = false }
  document.dispatchEvent(new Event('selectionchange'))
  flushFrame()
  onTestFinished(() => {
    unmount()
    document.removeEventListener('pointerdown', dismissQuote, true)
    selection.removeAllRanges()
    readRange.mockRestore()
    request.mockRestore()
    cancel.mockRestore()
    flow.remove()
  })
  return { button, dialog, create, selection, flushFrame, quote }
}

function pointer(target: EventTarget, type: string) {
  target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true }), {
    isPrimary: true, pointerId: 1,
  }))
}

it('opens on the first click even if the host dismisses the quote toolbar during the press', async () => {
  const { button, dialog, create, selection, flushFrame, quote } = setup()
  expect(button.style.left).toBe('188px')
  pointer(button, 'pointerdown')
  expect(quote.parentElement!.getAttribute('aria-hidden')).toBe('true')
  await Promise.resolve() // Deliver the toolbar mutation before the next layout pass.
  flushFrame()
  expect(button.hidden).toBe(false)
  expect(button.style.left).toBe('188px')

  selection.removeAllRanges()
  pointer(button, 'pointerup')
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
  expect(dialog.open).toBe(true)
  expect(dialog.querySelector('textarea')?.value).toBe('选中的任务')
  expect(document.activeElement).toBe(dialog.querySelector('textarea'))
  expect(create).not.toHaveBeenCalled()
})

it('repositions after a canceled press and still opens through keyboard activation', () => {
  const { button, dialog, flushFrame } = setup()
  pointer(button, 'pointerdown')
  pointer(button, 'pointercancel')
  flushFrame()
  expect(dialog.open).toBe(false)
  expect(button.style.left).toBe('95px')
  button.click()
  expect(dialog.open).toBe(true)
})
