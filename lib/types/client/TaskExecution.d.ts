import type { ReactNode } from 'react';
import type { Translate } from './AutoTodoPage.tsx';
import { type Task, type TaskRun } from './board-model.ts';
import type { ExecutionActions, ExecutionStatus } from './execution-actions.ts';
interface TaskExecutionProps {
    task: Task;
    date: string;
    t: Translate;
    execution: ExecutionActions;
    render: (status: ExecutionStatus | undefined, button: ReactNode, details: ReactNode, failed: boolean) => ReactNode;
}
export declare function useTaskRunStatus(run: TaskRun | undefined, execution: ExecutionActions | undefined): ExecutionStatus | undefined;
export declare function TaskExecution(props: TaskExecutionProps): import("react").JSX.Element;
export {};
