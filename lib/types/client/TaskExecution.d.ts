import type { Translate } from './AutoTodoPage.tsx';
import { type Task } from './board-model.ts';
import type { ExecutionActions } from './execution-actions.ts';
export declare function TaskExecution(props: {
    task: Task;
    date: string;
    t: Translate;
    execution: ExecutionActions;
}): import("react").JSX.Element;
