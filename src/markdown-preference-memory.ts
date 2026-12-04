import { mkdir, open, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { hostModule } from './host-dependencies.ts'
import { preferenceRuleSchema, type PreferenceRule } from './preference-memory.ts'

const { withFileLock, writeFileAtomic } = await hostModule<typeof import('@deepseek-ai/dsh-atomic-write')>('@deepseek-ai/dsh-atomic-write')

const MAX_RULES = 50
const MAX_BYTES = 128 * 1024
const RECALL_LIMIT = 5
const FENCE = '```'
const HEADER = '# Auto-todo preferences (v1)\n\n' + FENCE + 'text\n'
const FOOTER = FENCE + '\n'
const wordSegments = new Intl.Segmenter('und', { granularity: 'word' })

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
}

function keepLatest(rules: Iterable<PreferenceRule>): PreferenceRule[] {
  const latest = new Map<string, PreferenceRule>()
  for (const rule of rules) {
    const key = rule.field + ':' + normalize(rule.condition)
    latest.delete(key)
    latest.set(key, rule)
  }
  return [...latest.values()].slice(-MAX_RULES)
}

function format(rules: readonly PreferenceRule[]): string {
  const entries = rules.map(({ field, condition, preference }) =>
    'Field: ' + field + '\nCondition: ' + condition + '\nPreference: ' + preference)
  return HEADER + (entries.length ? entries.join('\n\n') + '\n' : '') + FOOTER
}

function parse(text: string): PreferenceRule[] {
  const document = text.replace(/\r\n/g, '\n')
  if (!document.startsWith(HEADER) || !document.endsWith(FOOTER)) throw new Error('Malformed preference Markdown')
  const body = document.slice(HEADER.length, -FOOTER.length)
  if (!body) return []
  if (!body.endsWith('\n')) throw new Error('Malformed preference Markdown')
  const entries = body.slice(0, -1).split('\n\n')
  if (entries.length > MAX_RULES) throw new Error('Too many preference Markdown rules')
  return entries.map(entry => {
    const match = /^Field: ([a-z]+)\nCondition: ([^\r\n]+)\nPreference: ([^\r\n]+)$/.exec(entry)
    if (!match || match[0] !== entry) throw new Error('Malformed preference Markdown')
    const result = preferenceRuleSchema.safeParse({ field: match[1], condition: match[2], preference: match[3] })
    if (!result.success) throw new Error('Malformed preference Markdown')
    return result.data
  })
}

function words(text: string): Set<string> {
  const result = new Set<string>()
  for (const part of wordSegments.segment(normalize(text))) {
    if (part.isWordLike) result.add(part.segment)
  }
  return result
}

export class MarkdownPreferenceMemory {
  private readonly file: string

  constructor(profileDirectory: string) {
    this.file = join(profileDirectory, 'data', 'auto-todo', 'preferences.md')
  }

  private async load(signal: AbortSignal): Promise<PreferenceRule[]> {
    signal.throwIfAborted()
    let file: FileHandle
    try {
      file = await open(this.file, 'r')
    } catch (error) {
      signal.throwIfAborted()
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    try {
      const bytes = Buffer.alloc(MAX_BYTES + 1)
      let length = 0
      while (length < bytes.length) {
        signal.throwIfAborted()
        const { bytesRead } = await file.read(bytes, length, bytes.length - length, length)
        if (!bytesRead) break
        length += bytesRead
      }
      signal.throwIfAborted()
      if (length > MAX_BYTES) throw new Error('Oversized preference Markdown')
      return parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
    } finally {
      await file.close()
    }
  }

  async recall(query: string, signal: AbortSignal): Promise<PreferenceRule[]> {
    const rules = keepLatest(await this.load(signal))
    signal.throwIfAborted()
    const terms = words(query.slice(0, 1_200))
    return rules.map((rule, index) => {
      let score = 0
      for (const term of words(rule.condition)) if (terms.has(term)) score++
      return { rule, index, score }
    }).sort((left, right) => right.score - left.score || right.index - left.index)
      .slice(0, RECALL_LIMIT).map(({ rule }) => rule)
  }

  async retain(rules: readonly PreferenceRule[], signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    if (!rules.length) return
    const incoming = rules.map(rule => preferenceRuleSchema.parse(rule))
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    try {
      await withFileLock(this.file, async () => {
        const current = await this.load(signal)
        const contents = format(keepLatest([...current, ...incoming]))
        signal.throwIfAborted()
        await writeFileAtomic(this.file, contents, { mode: 0o600, dirMode: 0o700 })
      }, { signal })
    } catch (error) {
      signal.throwIfAborted()
      throw error
    }
  }
}
