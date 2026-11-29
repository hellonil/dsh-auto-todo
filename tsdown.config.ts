import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const harnessSource = process.env.DSH_SOURCE_ROOT
if (!harnessSource) throw new Error('Set DSH_SOURCE_ROOT to a built DeepSeek Harness source checkout')
const preset = pathToFileURL(join(harnessSource, 'packages/client/tsdown.client.ts'))
const { clientBundle } = await import(preset.href)
const { standardDecoratorPlugin } = await import(pathToFileURL(join(harnessSource, 'vitest.shared.ts')).href)

export default clientBundle(import.meta.dirname, ['src/index.ts'], {
  hostPhase: true,
  lib: { plugins: [standardDecoratorPlugin()] },
})
