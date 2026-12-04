import { type Board, type Column, type DragSubject, type DropTarget, type Inspiration, type TaskPatch } from './client/board-model.ts';
import type { TaskEnrichment, TaskSuggestions } from './types.ts';
/** Inputs used by classification, captured before sending the request. */
export declare function taskClassificationFingerprint(board: Board, id: string): string | undefined;
export declare function taskEnrichmentContext(board: Board, id: string): {
    task: import("./client/board-model.ts").Task;
    input: TaskEnrichment;
    candidates: import("./client/board-model.ts").Tag[];
    fingerprint: string;
} | undefined;
export type TaskEnrichmentPatch = Pick<TaskPatch, 'title' | 'start' | 'due' | 'priority' | 'tagIds' | 'workspaceId'> & {
    description?: string;
};
export declare function suggestedTaskPatch(context: NonNullable<ReturnType<typeof taskEnrichmentContext>>, result: TaskSuggestions, explicit?: TaskPatch): TaskEnrichmentPatch;
/** Shared task mutations addressed by the two client views. */
export declare const boardActions: {
    addTask: (draft: Board, column: Column, title: string, date: string, tagIds: string[], now: number) => string | null;
    setCompleted: (draft: Board, id: string, date: string, done: boolean) => void;
    updateTask: (draft: Board, id: string, patch: TaskPatch) => void;
    addNote: (draft: Board, taskId: string, text: string) => void;
    updateNote: (draft: Board, taskId: string, noteId: string, text: string) => void;
    deleteNote: (draft: Board, taskId: string, noteId: string) => void;
    toggleTaskTag: (draft: Board, taskId: string, tagId: string) => void;
    saveTag: (draft: Board, name: string, color: string, description: string, id?: string) => void;
    deleteTag: (draft: Board, tagId: string) => void;
    togglePin: (draft: Board, tagId: string) => void;
    deleteTask: (draft: Board, id: string) => void;
    moveToInspiration: (draft: Board, id: string, now: number) => void;
    setInspirationStatus: (draft: Board, id: string, status: Inspiration["status"]) => void;
    addTaskTags: (draft: Board, id: string, tagIds: string[], fingerprint?: string) => void;
    enrichTask: (draft: Board, id: string, { description, ...patch }: TaskEnrichmentPatch, fingerprint: string) => void;
    syncDay: (draft: Board, source: string, target: string) => void;
    clearDay: (draft: Board, date: string) => void;
    renameGroup: (draft: Board, id: string, title: string) => void;
    dissolveGroup: (draft: Board, id: string) => void;
    applyDrop: (draft: Board, subject: DragSubject, target: DropTarget, date?: string) => void;
    setViewedDate: (draft: Board, date: string) => void;
    setListHeight: (draft: Board, height: number, viewport: number) => void;
    reset: (draft: Board, today: string) => void;
};
