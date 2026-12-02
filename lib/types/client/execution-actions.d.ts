import type { TaskRun } from './board-model.ts';
export interface ExecutionWorkspace {
    workspaceId: string;
    title: string;
    path: string;
}
export type ExecutionStatus = 'queued' | 'running' | 'waiting' | 'finished' | 'unavailable' | 'submitted';
export interface ExecutionInput {
    taskId: string;
    date: string;
    workspaceId: string;
    text: string;
    requestId: string;
}
interface Source<Value> {
    getSnapshot(): Value;
    subscribe(listener: () => void): () => void;
}
export interface ExecutionActions {
    list: Source<readonly ExecutionWorkspace[] | null | undefined>;
    start(input: ExecutionInput): Promise<TaskRun>;
    watch(sessionId: string, listener: (status: ExecutionStatus) => void): () => void;
    open(sessionId: string): void;
}
type WorkspaceSnapshot = {
    items: readonly ExecutionWorkspace[];
    state: string;
    phase?: string;
};
type SessionState = {
    running: boolean;
    queue: readonly unknown[] | null;
    pendingInput: readonly unknown[];
};
export declare function executionStatus(state: SessionState): ExecutionStatus;
interface ExecutionDependencies {
    workspaceList: Source<WorkspaceSnapshot> | undefined;
    start(input: ExecutionInput): Promise<TaskRun>;
    observe(sessionId: string, signal: AbortSignal): AsyncIterable<SessionState> | undefined;
    readState(sessionId: string, signal: AbortSignal): Promise<SessionState>;
    open(sessionId: string): void;
}
export declare function createExecutionActions(deps: ExecutionDependencies): ExecutionActions & {
    dispose(): void;
};
export {};
