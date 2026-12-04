import type { UserMessage } from '@deepseek-ai/dsh-llm';
import { z } from 'zod';
import { type TaskRun } from './client/board-model.ts';
import type { HostBoard } from './host-board.ts';
declare const requestSchema: z.ZodObject<{
    taskId: z.ZodString;
    date: z.ZodISODate;
    workspaceId: z.ZodString;
    text: z.ZodString;
    requestId: z.ZodUUID;
    sessionId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type TaskRunRequest = z.infer<typeof requestSchema>;
export declare function decodeTaskRunRequest(json: string): TaskRunRequest;
declare module '@deepseek-ai/dsh-llm' {
    interface MessageSourceMap {
        'auto-todo': {
            kind: 'auto-todo';
            requestId: string;
        };
    }
}
interface SessionOperations {
    hasWorkspace(workspaceId: string): boolean;
    hasSession(workspaceId: string, sessionId: string): boolean;
    create(workspaceId: string): Promise<string>;
    resolveAgent(sessionId: string): Promise<{
        agent: {
            followup(message: UserMessage): void;
        };
    } | {
        error: unknown;
    }>;
}
export declare function startTaskRun(board: HostBoard, sessions: SessionOperations, input: TaskRunRequest): Promise<TaskRun>;
export {};
