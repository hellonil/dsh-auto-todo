/**
 * Tasks panel: a date board, tag filter, and stats.
 * The page keeps viewing state and uses the board store for task edits.
 */
import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots';
import { type Board } from './board-model.ts';
import type { BoardActions } from './board-store.ts';
import type { ModelActions } from './model-actions.ts';
import type { ExecutionActions } from './execution-actions.ts';
import type { TaskActions, TaskActivity } from './task-actions.ts';
/** Services injected into the daily task board. */
export interface AutoTodoInjected {
    /** Current time in epoch milliseconds. */
    now: () => number;
    actions: BoardActions;
    model: ModelActions;
    tasks: TaskActions;
    execution?: ExecutionActions | undefined;
    hooks: {
        board: HostObservable<Board>;
        activity: HostObservable<TaskActivity>;
    };
}
/** Framework props for the tasks main panel. */
export type AutoTodoPageProps = InjectFace<AutoTodoInjected> & PropsLocale<'autoTodo'>;
/** Daily task dictionary translator. */
export type Translate = AutoTodoPageProps['t'];
/**
 * Render the tasks panel.
 * @param props - board store, clock, and copy.
 * @returns the tasks or stats page.
 */
export declare function AutoTodoPage({ useBoard, useActivity, actions, model, tasks, execution, now, t }: AutoTodoPageProps): import("react").JSX.Element;
