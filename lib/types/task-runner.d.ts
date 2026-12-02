import { z } from 'zod';
import { type TaskRun } from './client/board-model.ts';
import type { HostBoard } from './host-board.ts';
declare const requestSchema: z.ZodObject<{
    taskId: z.ZodString;
    date: z.ZodISODate;
    workspaceId: z.ZodString;
    text: z.ZodString;
    requestId: z.ZodUUID;
}, z.core.$strict>;
export type TaskRunRequest = z.infer<typeof requestSchema>;
export declare function decodeTaskRunRequest(json: string): TaskRunRequest;
interface SessionOperations {
    hasWorkspace(workspaceId: string): boolean;
    create(workspaceId: string): Promise<string>;
    prompt(sessionId: string, requestId: string, text: string): Promise<void>;
}
export declare function startTaskRun(board: HostBoard, sessions: SessionOperations, input: TaskRunRequest): Promise<TaskRun>;
export {};
