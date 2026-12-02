/** Board actions shared by the local fixture and the workspace client. */
import { type BakedActions, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import { boardActions } from "../board-actions.ts";
import { type Board } from './board-model.ts';
type LocalActions = BakedActions<Board, typeof boardActions>;
/** Both in-memory and workspace actions support the same UI call sites. */
export type BoardActions = {
    [Name in keyof LocalActions]: (...args: Parameters<LocalActions[Name]>) => Name extends 'addTask' ? string | null | Promise<string | null> : void | Promise<void>;
};
export interface BoardStore extends ObservableSnapshot<Board> {
    actions: BoardActions;
}
/** Create a standalone board for components and tests. */
export declare function createBoardStore(): {
    create(scopeKey?: string): {
        actions: {
            addTask(column: import("./board-model.ts").Column, title: string, date: string, tagIds: string[], now: number): string | null;
            setCompleted: (id: string, date: string, done: boolean) => void;
            updateTask: (id: string, patch: import("./board-model.ts").TaskPatch) => void;
            addNote: (taskId: string, text: string) => void;
            updateNote: (taskId: string, noteId: string, text: string) => void;
            deleteNote: (taskId: string, noteId: string) => void;
            toggleTaskTag: (taskId: string, tagId: string) => void;
            saveTag: (name: string, color: string, description: string, id?: string | undefined) => void;
            deleteTag: (tagId: string) => void;
            togglePin: (tagId: string) => void;
            deleteTask: (id: string) => void;
            moveToInspiration: (id: string, now: number) => void;
            setInspirationStatus: (id: string, status: "normal" | "archived") => void;
            addTaskTags: (id: string, tagIds: string[], fingerprint?: string | undefined) => void;
            syncDay: (source: string, target: string) => void;
            clearDay: (date: string) => void;
            renameGroup: (id: string, title: string) => void;
            dissolveGroup: (id: string) => void;
            applyDrop: (subject: import("./board-model.ts").DragSubject, target: import("./board-model.ts").DropTarget, date?: string | undefined) => void;
            setViewedDate: (date: string) => void;
            setListHeight: (height: number, viewport: number) => void;
            reset: (today: string) => void;
        };
        store: import("@deepseek-ai/dsh-client-store").SnapshotStore<Board>;
        getSnapshot(): Board;
        subscribe(fn: () => void): () => void;
        clearPersisted(): void;
    };
    spec: import("@deepseek-ai/dsh-client-store").StoreSpec<Board, {
        addTask: (draft: Board, column: import("./board-model.ts").Column, title: string, date: string, tagIds: string[], now: number) => string | null;
        setCompleted: (draft: Board, id: string, date: string, done: boolean) => void;
        updateTask: (draft: Board, id: string, patch: import("./board-model.ts").TaskPatch) => void;
        addNote: (draft: Board, taskId: string, text: string) => void;
        updateNote: (draft: Board, taskId: string, noteId: string, text: string) => void;
        deleteNote: (draft: Board, taskId: string, noteId: string) => void;
        toggleTaskTag: (draft: Board, taskId: string, tagId: string) => void;
        saveTag: (draft: Board, name: string, color: string, description: string, id?: string) => void;
        deleteTag: (draft: Board, tagId: string) => void;
        togglePin: (draft: Board, tagId: string) => void;
        deleteTask: (draft: Board, id: string) => void;
        moveToInspiration: (draft: Board, id: string, now: number) => void;
        setInspirationStatus: (draft: Board, id: string, status: import("./board-model.ts").Inspiration["status"]) => void;
        addTaskTags: (draft: Board, id: string, tagIds: string[], fingerprint?: string) => void;
        syncDay: (draft: Board, source: string, target: string) => void;
        clearDay: (draft: Board, date: string) => void;
        renameGroup: (draft: Board, id: string, title: string) => void;
        dissolveGroup: (draft: Board, id: string) => void;
        applyDrop: (draft: Board, subject: import("./board-model.ts").DragSubject, target: import("./board-model.ts").DropTarget, date?: string) => void;
        setViewedDate: (draft: Board, date: string) => void;
        setListHeight: (draft: Board, height: number, viewport: number) => void;
        reset: (draft: Board, today: string) => void;
    }>;
};
/** Tag fields the settings dialog edits. Re-exported for the page's prop types. */
export type { Tag } from './board-model.ts';
