import type { BoardStore } from './board-store.ts';
export interface BoardRemote {
    boardSnapshot(revision: number): Promise<string>;
    boardImport(snapshot: string): Promise<string>;
    boardApply(operation: string): Promise<string>;
}
type LoadState = 'loading' | 'needsImport' | 'ready' | 'loadFailed';
type SyncState = {
    load: LoadState;
    hasBoard: boolean;
    saveFailed: boolean;
    migrationFailed: boolean;
    migrationConflict: boolean;
};
/** The main panel and sidebar subscribe to the same workspace board. */
export declare function createWorkspaceBoard(remote: BoardRemote, importSource: (includeSeed: boolean) => string | null): {
    store: BoardStore;
    status: import("@deepseek-ai/dsh-client-store").SnapshotStore<SyncState>;
    attach: (main: boolean) => () => void;
    retry(): Promise<void>;
    dispose(): void;
};
export type WorkspaceBoard = ReturnType<typeof createWorkspaceBoard>;
export {};
