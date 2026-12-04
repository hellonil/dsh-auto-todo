import type { TaskRun } from './board-model.ts';
export interface ExecutionWorkspace {
    workspaceId: string;
    title: string;
    path: string;
    sessionIds?: readonly string[];
}
export type ExecutionStatus = 'queued' | 'running' | 'waiting' | 'finished' | 'succeeded' | 'failed' | 'unknown';
export interface ExecutionInput {
    taskId: string;
    date: string;
    workspaceId: string;
    sessionId?: string;
    text: string;
    requestId: string;
}
export interface ExecutionSession {
    title?: string;
    displayTitle?: string;
}
type SessionDirectory = {
    byId: Readonly<Record<string, ExecutionSession>>;
};
export declare function newExecutionRequestId(): string;
interface Source<Value> {
    getSnapshot(): Value;
    subscribe(listener: () => void): () => void;
}
export interface ExecutionActions {
    list: Source<readonly ExecutionWorkspace[] | null | undefined>;
    sessions?: Source<SessionDirectory>;
    start(input: ExecutionInput): Promise<TaskRun>;
    watch(sessionId: string, listener: (status: ExecutionStatus) => void): () => void;
    open(sessionId: string): void;
}
type WorkspaceSnapshot = {
    items: readonly ExecutionWorkspace[];
    archivedSessionIds?: readonly string[];
    state: string;
    phase?: string;
};
type SessionState = {
    running: boolean;
    queued: boolean;
    waiting: boolean;
    outcome?: 'succeeded' | 'failed';
};
export declare function executionStatus(state: SessionState | null): ExecutionStatus;
interface ExecutionDependencies {
    workspaceList: Source<WorkspaceSnapshot> | undefined;
    sessions?: Source<SessionDirectory>;
    statusSource?: Source<ReadonlyMap<string, {
        running: boolean | undefined;
        pendingInteraction: unknown;
    }>>;
    start(input: ExecutionInput): Promise<TaskRun>;
    readState(sessionId: string, signal: AbortSignal): Promise<SessionState | null>;
    open(sessionId: string): void;
}
export declare function createExecutionActions(deps: ExecutionDependencies): ExecutionActions & {
    dispose(): void;
};
export {};
