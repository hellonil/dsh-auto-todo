import { type Column } from './board-model.ts';
import type { BoardStore } from './board-store.ts';
import type { ModelActions } from './model-actions.ts';
export type ActivityState = 'classifying' | 'classifyFailed' | 'classifyNoTags';
export type TaskActivity = Partial<Record<string, ActivityState>>;
export declare function createTaskActions(store: BoardStore, model: Pick<ModelActions, 'classify' | 'enrich'>): {
    activity: import("@deepseek-ai/dsh-client-store").SnapshotStore<Partial<Record<string, ActivityState>>>;
    addTask(column: Column, title: string, date: string, tagIds: readonly string[], now: number): void;
    classifyTask: (id: string) => Promise<void>;
    dispose(): void;
};
export type TaskActions = Pick<ReturnType<typeof createTaskActions>, 'addTask' | 'classifyTask'>;
