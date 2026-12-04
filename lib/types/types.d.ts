/** Request and response types for the daily tasks model settings and actions. */
export interface TaskDshModel {
    provider: string;
    model: string;
}
export interface TaskModelGroup {
    id: string;
    name: string;
    models: {
        id: string;
        name: string;
    }[];
}
/** Model settings shared with the browser. */
export interface TaskModelSettings {
    mode: 'dsh' | 'jev';
    endpoint: string;
    model: string;
    keyConfigured: boolean;
    dshProvider: string;
    dshModel: string;
    learnPreferences?: boolean;
    selection?: TaskDshModel;
}
/** A settings update. Omitting key retains the key for the same endpoint. */
export interface TaskModelUpdate {
    mode: TaskModelSettings['mode'];
    endpoint: string;
    model: string;
    key?: string;
    learnPreferences?: boolean;
    selection?: TaskDshModel;
}
export interface TaskMemorySettings {
    enabled: boolean;
    source: 'markdown' | 'hindsight';
    hindsightEndpoint?: string;
}
export declare const DEFAULT_HINDSIGHT_ENDPOINT = "http://127.0.0.1:9077";
export declare const AUTO_TODO_HINDSIGHT_BANK = "auto-todo-preferences";
export type TaskHindsightStatus = 'connected' | 'uninitialized' | 'unauthorized' | 'unavailable';
/** Task text and the existing tags considered for classification. */
export interface TaskClassification {
    title: string;
    notes: string[];
    assignedTags: {
        name: string;
        description: string;
    }[];
    candidates: {
        name: string;
        description: string;
    }[];
}
export interface TaskEnrichment extends TaskClassification {
    start: string;
    column: 'must' | 'optional';
}
export interface TaskSuggestions {
    title: string;
    description?: string | undefined;
    tagIndexes?: number[] | undefined;
    start: string;
    due?: string | undefined;
    priority: 'P1' | 'P2' | 'P3' | 'P4';
    workspaceId?: string | undefined;
}
