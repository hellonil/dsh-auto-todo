/** Host APIs for the profile's task board and its optional model actions. */
import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { TaskClassification, TaskModelGroup, TaskModelSettings, TaskModelUpdate } from './types.ts';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        'autoTodo/invalidSettings': Record<string, never>;
        'autoTodo/jevFailed': Record<string, never>;
        'autoTodo/executionForbidden': Record<string, never>;
        'autoTodo/modelFailed': Record<string, never>;
    }
}
/** Model operations for the browser board. */
export default class AutoTodoModel extends TypertRemoteService {
    static inject: string[];
    private readonly board;
    constructor(ctx: Context);
    /** Read a committed board only when it changed since the previous client snapshot. */
    boardSnapshot(revision: number): Promise<string>;
    /** Import a legacy client board once; the existing host board wins subsequent imports. */
    boardImport(snapshot: string): Promise<string>;
    /** Apply one validated operation to the latest host board. */
    boardApply(operation: string): Promise<string>;
    private startTaskRun;
    private read;
    private snapshot;
    /**
     * Read the model settings and current DSH default.
     * @returns settings and whether a JEV key is saved.
     */
    settings(): Promise<TaskModelSettings>;
    /**
     * Save the model route and its endpoint-bound credential.
     * @param request - settings and an optional replacement key.
     * @returns committed settings with the key omitted.
     */
    save(request: TaskModelUpdate): Promise<TaskModelSettings>;
    dshModels(): Promise<TaskModelGroup[]>;
    private jev;
    /**
     * List models using the entered settings, or the saved key for the same endpoint.
     * @param request - endpoint and optional key entered in the form.
     * @param signal - request cancellation.
     * @returns available model names.
     */
    models(request: TaskModelUpdate, signal: AbortSignal): Promise<string[]>;
    private hasWorkspace;
    private enrich;
    private generate;
    /**
     * Select existing tags for one task using its title, tags and notes.
     * @param task - task text and candidate tags in board order.
     * @param signal - request cancellation.
     * @returns zero or more indexes into the candidate tags.
     */
    classify(task: TaskClassification, signal: AbortSignal): Promise<number[]>;
    /**
     * Draft a tag description using the DSH text model.
     * @param content - tag name, existing description and tagged task titles.
     * @param signal - request cancellation.
     * @returns one description in the tag's language.
     */
    describeTag(content: string, signal: AbortSignal): Promise<string>;
}
