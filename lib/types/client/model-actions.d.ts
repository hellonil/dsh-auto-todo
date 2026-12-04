/** Model operations injected into the browser board. */
import type { TaskClassification, TaskHindsightStatus, TaskModelGroup, TaskModelSettings, TaskModelUpdate, TaskEnrichment, TaskMemorySettings, TaskSuggestions } from '../types.ts';
export declare function loadDshModels(host: () => Promise<{
    groups: TaskModelGroup[];
    failures: readonly unknown[];
}>, fallback: () => Promise<TaskModelGroup[]>): Promise<TaskModelGroup[]>;
/** Model routes and actions available to the board. */
export interface ModelActions {
    dshModels?: () => Promise<TaskModelGroup[]>;
    settings: () => Promise<TaskModelSettings>;
    save: (request: TaskModelUpdate) => Promise<TaskModelSettings>;
    memorySettings?: () => Promise<TaskMemorySettings>;
    saveMemorySettings?: (request: Partial<TaskMemorySettings>) => Promise<TaskMemorySettings>;
    hindsightStatus?: () => Promise<TaskHindsightStatus>;
    models: (request: TaskModelUpdate, signal: AbortSignal) => Promise<string[]>;
    classify: (task: TaskClassification, signal: AbortSignal) => Promise<number[]>;
    enrich: (task: TaskEnrichment, signal: AbortSignal) => Promise<TaskSuggestions>;
    describeTag: (content: string, signal: AbortSignal) => Promise<string>;
}
