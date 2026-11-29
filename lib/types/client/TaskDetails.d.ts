import type { Translate } from './AutoTodoPage.tsx';
import type { Task, TaskPatch } from './board-model.ts';
export declare function TaskDetails({ task, t, onUpdate }: {
    task: Task;
    t: Translate;
    onUpdate: (patch: TaskPatch) => void | Promise<void>;
}): import("react").JSX.Element;
