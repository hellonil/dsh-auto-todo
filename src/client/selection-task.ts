interface SelectionTaskOptions {
  currentSession(): string | undefined
  workspaceFor(sessionId: string): string | undefined
  create(title: string, workspaceId: string | undefined): Promise<string>
  copy(key: 'open' | 'title' | 'cancel' | 'confirm' | 'saving' | 'failed' | 'saved'): string
}

interface SelectionTarget { flow: Element; range: Range; text: string }

export function chatSelection(selection: Selection | null): SelectionTarget | null {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null
  const range = selection.getRangeAt(0)
  const element = (node: Node) => node.nodeType === 1 ? node as Element : node.parentElement
  const sourceAt = (node: Node) => {
    const parent = element(node)
    if (!parent || parent.closest('[data-text-interaction-exclude], [hidden], [inert], input, textarea, [contenteditable=true]')) return null
    return parent.closest('[data-text-interaction-source]')
  }
  const source = sourceAt(range.startContainer)
  if (!source || source !== sourceAt(range.endContainer)) return null
  const flow = source.closest('[data-chat-flow]')
  const text = range.toString()
  return flow && text.trim() ? { flow, range, text } : null
}

export function selectionTaskPosition(anchor: DOMRect, native: DOMRect | undefined, width: number, height: number,
  bounds: { left: number; right: number; top: number; bottom: number }): { left: number; top: number } | null {
  const gap = 8
  if (width > bounds.right - bounds.left || height > bounds.bottom - bounds.top) return null
  if (native) {
    const top = native.top + (native.height - height) / 2
    const left = [native.right + gap, native.left - width - gap]
      .find(position => position >= bounds.left && position + width <= bounds.right)
    if (left !== undefined && top >= bounds.top && top + height <= bounds.bottom) return { left, top }
  }
  const left = Math.max(bounds.left, Math.min(bounds.right - width, anchor.left + (anchor.width - width) / 2))
  const positions = native
    ? [Math.max(anchor.bottom, native.bottom) + gap, Math.min(anchor.top, native.top) - gap - height]
    : [anchor.top - height - gap, anchor.bottom + gap]
  const top = positions.find(position => position >= bounds.top && position + height <= bounds.bottom)
  return top === undefined ? null : { left, top }
}

export function mountSelectionTask(document: Document, options: SelectionTaskOptions): () => void {
  const view = document.defaultView
  if (!view) return () => {}
  const events = new AbortController()
  const { signal } = events
  const button = document.createElement('button')
  button.className = 'dsh-auto-todo-selection-button'
  button.type = 'button'
  button.hidden = true
  const dialog = document.createElement('dialog')
  dialog.className = 'dsh-auto-todo-selection-dialog'
  const form = document.createElement('form')
  const heading = document.createElement('h2')
  heading.id = 'dsh-auto-todo-selection-heading'
  dialog.setAttribute('aria-labelledby', heading.id)
  const title = document.createElement('textarea')
  title.rows = 4
  title.required = true
  const error = document.createElement('p')
  error.setAttribute('role', 'alert')
  error.hidden = true
  const actions = document.createElement('div')
  const cancel = document.createElement('button')
  cancel.type = 'button'
  const confirm = document.createElement('button')
  confirm.type = 'submit'
  actions.append(cancel, confirm)
  form.append(heading, title, error, actions)
  dialog.append(form)
  const notice = document.createElement('div')
  notice.className = 'dsh-auto-todo-selection-notice'
  notice.setAttribute('role', 'status')
  document.body.append(button, dialog, notice)
  let selecting = false
  let displayed: { session: string; flow: Element; text: string } | undefined
  let pressed: typeof displayed
  let pressedPointer: number | undefined
  let saving = false
  let frame = 0
  let timeout = 0
  let workspaceId: string | undefined
  let observed: Element | null = null
  const observer = new MutationObserver(() => schedule())

  function update(): void {
    frame = 0
    // The host can dismiss its quote toolbar before the browser dispatches click.
    // Keep the task button under the pointer until the press ends.
    if (pressedPointer !== undefined) return
    button.hidden = true
    displayed = undefined
    const session = options.currentSession()
    const target = !selecting && !dialog.open && session ? chatSelection(document.getSelection()) : null
    const flow = target ? target.flow : null
    if (observed !== flow) {
      observer.disconnect()
      observed = flow
      if (flow) observer.observe(flow, { attributes: true, childList: true, subtree: true, attributeFilter: ['aria-hidden', 'style', 'hidden'] })
    }
    if (!target || !session) return
    const flowBounds = target.flow.getBoundingClientRect()
    const scroll = target.flow.closest('[data-conversation-scroll]')?.getBoundingClientRect()
    const composer = target.flow.closest('[data-conversation-scroll]')?.querySelector('[data-composer-seat]')?.getBoundingClientRect()
    const bounds = {
      left: Math.max(8, flowBounds.left, scroll?.left ?? 0),
      right: Math.min(view!.innerWidth - 8, flowBounds.right, scroll?.right ?? Infinity),
      top: Math.max(8, scroll?.top ?? 0),
      bottom: Math.min(view!.innerHeight - 8, scroll?.bottom ?? Infinity, composer && composer.height > 0 ? composer.top : Infinity),
    }
    const anchor = Array.from(target.range.getClientRects()).find(rect =>
      rect.width > 0 && rect.height > 0 && rect.right > bounds.left && rect.left < bounds.right && rect.bottom > bounds.top && rect.top < bounds.bottom)
    if (!anchor) return
    const surface = target.flow.querySelector('[data-text-interaction-surface]:not([aria-hidden=true])')
    const native = surface?.querySelector('button')?.getBoundingClientRect()
    button.textContent = options.copy('open')
    button.style.visibility = 'hidden'
    button.hidden = false
    const size = button.getBoundingClientRect()
    const position = selectionTaskPosition(anchor, native && native.width > 0 ? native : undefined, size.width, size.height, bounds)
    button.hidden = !position
    if (position) {
      displayed = { session, flow: target.flow, text: target.text }
      button.style.left = position.left + 'px'
      button.style.top = position.top + 'px'
    }
    button.style.visibility = ''
  }

  function schedule(): void {
    if (frame === 0) frame = view!.requestAnimationFrame(update)
  }

  document.addEventListener('selectionchange', schedule, { signal })
  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || dialog.open) return
    pressed = undefined
    pressedPointer = undefined
    if (event.target === button && displayed) {
      pressed = displayed
      pressedPointer = event.pointerId
      event.preventDefault()
      return
    }
    selecting = true
    schedule()
  }, { signal, capture: true })
  for (const type of ['pointerup', 'pointercancel'] as const) document.addEventListener(type, event => {
    if (!event.isPrimary) return
    if (event.pointerId === pressedPointer) {
      pressedPointer = undefined
      if (type === 'pointercancel' || event.target !== button) pressed = undefined
    }
    selecting = false
    schedule()
  }, { signal, capture: true })
  document.addEventListener('scroll', schedule, { signal, capture: true, passive: true })
  view.addEventListener('resize', schedule, { signal })
  view.addEventListener('blur', () => {
    selecting = false
    pressed = undefined
    pressedPointer = undefined
    schedule()
  }, { signal })
  button.addEventListener('click', event => {
    const target = event.detail === 0 ? displayed : pressed
    pressed = undefined
    if (!target || !target.flow.isConnected || target.session !== options.currentSession() || dialog.open) return
    workspaceId = options.workspaceFor(target.session)
    heading.textContent = options.copy('open')
    title.setAttribute('aria-label', options.copy('title'))
    title.value = target.text
    confirm.textContent = options.copy('confirm')
    cancel.textContent = options.copy('cancel')
    confirm.disabled = false
    error.hidden = true
    dialog.showModal()
    document.getSelection()?.removeAllRanges()
    button.hidden = true
    displayed = undefined
    title.focus()
    title.setSelectionRange(title.value.length, title.value.length)
  }, { signal })
  title.addEventListener('input', () => { confirm.disabled = !title.value.trim(); error.hidden = true }, { signal })
  cancel.addEventListener('click', () => { if (!saving) dialog.close() }, { signal })
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault() }, { signal })
  form.addEventListener('submit', async event => {
    event.preventDefault()
    const value = title.value.trim()
    if (saving || !value) return
    saving = true
    error.hidden = true
    confirm.disabled = cancel.disabled = title.disabled = true
    confirm.textContent = options.copy('saving')
    try {
      await options.create(value, workspaceId)
      if (signal.aborted) return
      dialog.close()
      notice.textContent = options.copy('saved')
      view.clearTimeout(timeout)
      timeout = view.setTimeout(() => { notice.textContent = '' }, 3500)
    } catch {
      if (signal.aborted) return
      error.textContent = options.copy('failed')
      error.hidden = false
    } finally {
      saving = false
      confirm.disabled = cancel.disabled = title.disabled = false
      confirm.textContent = options.copy('confirm')
    }
  }, { signal })
  return () => {
    events.abort()
    observer.disconnect()
    view.cancelAnimationFrame(frame)
    view.clearTimeout(timeout)
    if (dialog.open) dialog.close()
    button.remove()
    dialog.remove()
    notice.remove()
  }
}
