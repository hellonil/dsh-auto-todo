import { expect, it, vi } from 'vitest'
import { parsePreferenceRules, PreferenceMemory } from '../src/preference-memory.ts'

const preference = { field: 'priority', condition: 'Routine planning', preference: 'Prefer P3 when no urgency is stated' } as const
const bank = 'http://127.0.0.1:9077/v1/default/banks/auto-todo-preferences'
const signal = new AbortController().signal

it('checks the configured bank without creating it and distinguishes connection results', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ bank_id: 'auto-todo-preferences', total_nodes: 0 }))
    .mockResolvedValueOnce(Response.json({ detail: "Bank 'auto-todo-preferences' not found" }, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response('not a Hindsight service', { status: 404 }))
  const memory = new PreferenceMemory(request, 'https://hindsight.example.test')
  for (const status of ['connected', 'uninitialized', 'unauthorized', 'unavailable']) {
    await expect(memory.status(signal)).resolves.toBe(status)
  }
  for (const call of request.mock.calls) {
    expect(call).toEqual(['https://hindsight.example.test/v1/default/banks/auto-todo-preferences/stats', { redirect: 'error', signal }])
  }
})

it('stores only validated rules and recalls from the same dedicated bank across queries', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ success: true, bank_id: 'auto-todo-preferences' }))
    .mockResolvedValueOnce(Response.json({ results: [{ text: 'invalid' }, { text: JSON.stringify(preference) }] }))
    .mockResolvedValueOnce(Response.json({ results: [] }))
  const memory = new PreferenceMemory(request)
  await memory.retain([preference], signal)
  expect(await memory.recall('Task in one workspace', signal)).toEqual([preference])
  expect(await memory.recall('Task in another workspace', signal)).toEqual([])
  expect(request.mock.calls.map(([url, options]) => [url, options?.method])).toEqual([
    [bank, 'PUT'], [bank + '/memories', 'POST'], [bank + '/memories/recall', 'POST'], [bank + '/memories/recall', 'POST'],
  ])
  expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body))).toEqual({
    items: [{ content: JSON.stringify(preference), tags: ['auto-todo-distilled-preference'] }],
  })
})

it('rejects invalid, private or non-generative rules before making any write', async () => {
  const request = vi.fn<typeof fetch>()
  const memory = new PreferenceMemory(request)
  for (const invalid of [
    { ...preference, raw: 'a task note' }, { ...preference, field: 'completed' },
    { ...preference, condition: 'Task for someone@example.test' },
  ]) expect(() => parsePreferenceRules(JSON.stringify([invalid]))).toThrow()
  await expect(memory.retain([{ ...preference, preference: 'See C:/Users/example/task' }], signal)).rejects.toThrow()
  await memory.retain([], signal)
  expect(request).not.toHaveBeenCalled()
})

it('rejects oversize and stops before networking when cancelled', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response('x'.repeat(129 * 1024)))
  const memory = new PreferenceMemory(request)
  await expect(memory.recall('query', AbortSignal.abort())).rejects.toThrow()
  expect(request).not.toHaveBeenCalled()
  await expect(memory.recall('query', signal)).rejects.toThrow('Oversized Hindsight response')
})
