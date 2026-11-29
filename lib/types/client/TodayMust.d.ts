import type { HostObservable, InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots';
import { type Board } from './board-model.ts';
import type { BoardActions } from './board-store.ts';
import type { TaskActions, TaskActivity } from './task-actions.ts';
/**
 * Label the tab with the daily task icon.
 * @param props - localized copy.
 * @returns the tab title.
 */
export declare function TodayMustTitle({ t }: PropsLocale<'autoTodo'>): import("react").JSX.Element;
/** Shared board subscription and task actions for the sidebar. */
export interface TodayMustInjected {
    now: () => number;
    actions: Pick<BoardActions, 'setCompleted'>;
    tasks: Pick<TaskActions, 'addTask'>;
    hooks: {
        board: HostObservable<Board>;
        activity: HostObservable<TaskActivity>;
    };
}
/**
 * Show today's required tasks with the board's add and completion controls.
 * @param props - shared board, clock and localized text.
 * @returns the right-sidebar tab body.
 */
export declare function TodayMust({ useBoard, useActivity, now, actions, tasks: taskActions, t }: InjectFace<TodayMustInjected> & PropsLocale<'autoTodo'>): import("react").JSX.Element | null;
