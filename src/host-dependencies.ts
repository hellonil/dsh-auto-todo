import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
const anchors = [
  process.env.DSH_INSTALL_DIR && join(process.env.DSH_INSTALL_DIR, 'package.json'),
  resources && join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'),
]
const hostAnchor = anchors.find(anchor => anchor && existsSync(anchor))
const hostRequire = hostAnchor ? createRequire(hostAnchor) : undefined

/** Use the host’s shared modules when the launcher supplies an installation. */
export async function hostModule<T>(name: string): Promise<T> {
  return await import(hostRequire ? pathToFileURL(hostRequire.resolve(name)).href : name) as T
}
