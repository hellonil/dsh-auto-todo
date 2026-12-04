/** Model operations injected into the browser board. */
import type { TaskClassification, TaskHindsightStatus, TaskModelGroup, TaskModelSettings, TaskModelUpdate, TaskEnrichment, TaskMemorySettings, TaskSuggestions } from '../types.ts'

export async function loadDshModels(
  host: () => Promise<{ groups: TaskModelGroup[]; failures: readonly unknown[] }>,
  fallback: () => Promise<TaskModelGroup[]>,
): Promise<TaskModelGroup[]> {
  const catalog = await Promise.resolve().then(host).catch(() => undefined)
  if (catalog && (catalog.groups.length > 0 || catalog.failures.length === 0)) return catalog.groups
  return fallback()
}

/** Model routes and actions available to the board. */
export interface ModelActions {
  dshModels?: () => Promise<TaskModelGroup[]>
  settings: () => Promise<TaskModelSettings>
  save: (request: TaskModelUpdate) => Promise<TaskModelSettings>
  memorySettings?: () => Promise<TaskMemorySettings>
  saveMemorySettings?: (request: Partial<TaskMemorySettings>) => Promise<TaskMemorySettings>
  hindsightStatus?: () => Promise<TaskHindsightStatus>
  models: (request: TaskModelUpdate, signal: AbortSignal) => Promise<string[]>
  classify: (task: TaskClassification, signal: AbortSignal) => Promise<number[]>
  enrich: (task: TaskEnrichment, signal: AbortSignal) => Promise<TaskSuggestions>
  describeTag: (content: string, signal: AbortSignal) => Promise<string>
}
