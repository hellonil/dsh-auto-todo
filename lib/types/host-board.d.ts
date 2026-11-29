import type { Board } from './client/board-model.ts';
export type CreateRequests = Record<string, {
    taskId: string;
    fingerprint: string;
}>;
export declare const IMPORT_REQUIRED = "Open Daily tasks in the desktop app to import the existing board first.";
/** One durable board per profile. Every writer loads the latest document under the same lock. */
export declare class HostBoard {
    readonly file: string;
    constructor(profileDirectory: string);
    private load;
    private write;
    getSnapshot(known: number): Promise<{
        revision: number;
        board: Board;
    } | {
        revision: number;
    } | null>;
    read(): Promise<Board>;
    import(value: string): Promise<{
        revision: number;
        board: Board;
    }>;
    apply<T>(operation: (draft: Board, requests: CreateRequests) => T): Promise<{
        result: T;
        revision: number;
        board: Board;
    }>;
    mutate<T>(operation: (draft: Board, requests: CreateRequests) => T): Promise<T>;
}
