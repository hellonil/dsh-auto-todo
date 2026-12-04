import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { MarkdownPreferenceMemory } from '../src/markdown-preference-memory.ts'
import type { PreferenceRule } from '../src/preference-memory.ts'

const signal = new AbortController().signal
const rule = (condition: string, preference = 'Keep it concise'): PreferenceRule => ({ field: 'title', condition, preference })
let profile: string
let file: string
let memory: MarkdownPreferenceMemory

beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'auto-todo-preferences-'))
  file = join(profile, 'data', 'auto-todo', 'preferences.md')
  memory = new MarkdownPreferenceMemory(profile)
})

afterEach(async () => {
  await rm(profile, { recursive: true, force: true })
})

it('treats a missing file as empty without creating it', async () => {
  await expect(memory.recall('anything', signal)).resolves.toEqual([])
  await memory.retain([], signal)
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('writes readable UTF-8 in a fixed format and reopens CRLF-edited documents', async () => {
  const saved = rule('例行采购', '用 [分类] 标记 `优先级`')
  await memory.retain([saved], signal)
  const text = await readFile(file, 'utf8')
  expect(text).toBe('# Auto-todo preferences (v1)\n\n```text\nField: title\nCondition: 例行采购\nPreference: 用 [分类] 标记 `优先级`\n```\n')
  await writeFile(file, text.replaceAll('\n', '\r\n'))
  await expect(new MarkdownPreferenceMemory(profile).recall('例行采购', signal)).resolves.toEqual([saved])
})

it('uses the latest normalized condition per field and keeps only the latest 50 rules', async () => {
  const first = rule('Routine planning', 'Original option')
  const updated = rule('ＲＯＵＴＩＮＥ   Planning', 'Newest option')
  const otherField = { ...first, field: 'priority' } as const
  const fillers = Array.from({ length: 50 }, (_, index) => rule('Category ' + index))
  await memory.retain([first, ...fillers.slice(0, 2), otherField, ...fillers.slice(2, 48)], signal)
  await memory.retain([...fillers.slice(48), updated], signal)
  const text = await readFile(file, 'utf8')
  expect(text.match(/^Field: /gm)).toHaveLength(50)
  expect(text).not.toContain('Category 0\n')
  expect(text).not.toContain('Category 1\n')
  expect((await memory.recall('routine planning', signal)).slice(0, 2)).toEqual([updated, otherField])
})

it('ranks condition matches by overlap and breaks ties by recency before filling with newest rules', async () => {
  const strongest = rule('Quarterly budget review')
  const weakOld = rule('Budget meeting')
  const weakNew = rule('Budget planning')
  const unrelated = ['Release', 'Inventory', 'Planning', '例行采购', 'Receipts'].map(condition => rule(condition))
  await memory.retain([strongest, weakOld, weakNew, ...unrelated], signal)
  expect(await memory.recall('QUARTERLY budget', signal)).toEqual([strongest, weakNew, weakOld, unrelated[4], unrelated[3]])
  expect(await memory.recall('下周安排例行采购', signal)).toEqual([unrelated[3], unrelated[4], unrelated[2], unrelated[1], unrelated[0]])
  expect(await memory.recall('', signal)).toEqual([...unrelated].reverse())
})

it('serializes separate writers without dropping any retained rules', async () => {
  const rules = ['Release', 'Receipts', 'Inventory', 'Budget'].map(condition => rule(condition))
  await Promise.all(rules.map(saved => new MarkdownPreferenceMemory(profile).retain([saved], signal)))
  expect(await memory.recall('', signal)).toEqual(expect.arrayContaining(rules))
  await expect(readFile(file + '.lock')).rejects.toMatchObject({ code: 'ENOENT' })
})

it('preserves malformed or oversized documents byte for byte and rejects invalid rules', async () => {
  await expect(memory.retain([rule('Routine', 'https://example.test')], signal)).rejects.toThrow()
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
  await memory.retain([rule('Routine')], signal)
  const original = await readFile(file, 'utf8')
  const entry = 'Field: title\nCondition: Routine\nPreference: Keep it concise\n'
  const invalidDocuments = [
    [Buffer.from('Unrecognized Markdown\n'), 'Malformed preference Markdown'],
    [Buffer.from(original.replace('Field: title', 'Field: completed')), 'Malformed preference Markdown'],
    [Buffer.from(original.replace('Keep it concise', 'Email contact@example.test')), 'Malformed preference Markdown'],
    [Buffer.concat([Buffer.from(original), Buffer.from([0xff])]), TypeError],
    [Buffer.from(original.replace(entry, Array.from({ length: 51 }, (_, index) => entry.replace('Routine', 'Routine ' + index)).join('\n'))), 'Too many preference Markdown rules'],
    [Buffer.from(original.replace(entry, 'x'.repeat(128 * 1024) + '\n')), 'Oversized preference Markdown'],
  ] as const
  for (const [invalid, expectedError] of invalidDocuments) {
    await writeFile(file, invalid)
    await expect(memory.recall('Routine', signal)).rejects.toThrow(expectedError)
    await expect(memory.retain([rule('Replacement')], signal)).rejects.toThrow(expectedError)
    expect(await readFile(file)).toEqual(invalid)
  }
})

it('honors pre-abort and cancellation while waiting for a writer lock', async () => {
  const aborted = new Error('Cancelled before I/O')
  await expect(memory.recall('Routine', AbortSignal.abort(aborted))).rejects.toBe(aborted)
  await expect(memory.retain([rule('Routine')], AbortSignal.abort(aborted))).rejects.toBe(aborted)
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })

  await mkdir(dirname(file), { recursive: true })
  const lock = process.pid + '\n'
  await writeFile(file + '.lock', lock, { flag: 'wx' })
  await expect(memory.retain([rule('Routine')], AbortSignal.timeout(100))).rejects.toMatchObject({ name: 'TimeoutError' })
  await expect(readFile(file + '.lock', 'utf8')).resolves.toBe(lock)
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
})
