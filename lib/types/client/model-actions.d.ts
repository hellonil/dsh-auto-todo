/** Model operations injected into the browser board. */
import type { TaskClassification, TaskModelGroup, TaskModelSettings, TaskModelUpdate } from '../types.ts';
export declare function loadDshModels(host: () => Promise<{
    groups: TaskModelGroup[];
    failures: readonly unknown[];
}>, fallback: () => Promise<TaskModelGroup[]>): Promise<TaskModelGroup[]>;
/** Model routes and actions available to the board. */
export interface ModelActions {
    dshModels?: () => Promise<TaskModelGroup[]>;
    settings: () => Promise<TaskModelSettings>;
    save: (request: TaskModelUpdate) => Promise<TaskModelSettings>;
    models: (request: TaskModelUpdate, signal: AbortSignal) => Promise<string[]>;
    classify: (task: TaskClassification, signal: AbortSignal) => Promise<number[]>;
    describeTag: (content: string, signal: AbortSignal) => Promise<string>;
}
