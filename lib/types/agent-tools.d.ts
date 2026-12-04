/** Native agent tools for the persistent Tasks board. */
import type { Context } from '@deepseek-ai/cordis';
import type { Board, Task, TaskPatch } from './client/board-model.ts';
export interface AgentToolService {
    read(): Promise<Board>;
    mutate<T>(operation: (board: Board, requests: Record<string, {
        taskId: string;
        fingerprint: string;
    }>) => T): Promise<T>;
}
export declare function registerAgentTools(ctx: Context, service: AgentToolService, enrich?: (task: Task, explicit: TaskPatch, signal: AbortSignal) => Promise<Task | undefined>, hasWorkspace?: (id: string) => boolean): void;
