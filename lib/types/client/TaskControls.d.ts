/** Input and row presentation shared by the board and today's sidebar list. */
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { type Tag, type Task } from './board-model.ts';
import type { Translate } from './AutoTodoPage.tsx';
import type { ExecutionActions, ExecutionStatus } from './execution-actions.ts';
import type { ActivityState } from './task-actions.ts';
/** Named tag swatches accepted by the editor. */
export declare const TAG_COLORS: readonly ["white", "orange", "amber", "green", "cyan", "blue", "violet", "pink", "red"];
/** Resolve the foreground and background of a board tag. */
export declare function tagPaint(color: string): {
    className: string;
    style?: {
        background: string;
        color: string;
    };
};
/** Submit Enter outside an IME composition or Shift+Enter. */
export declare function submitEnter(event: ReactKeyboardEvent, submit: () => void): void;
/** Render the add field shared by a task column and its sidebar view. */
export declare function TaskInput({ label, value, onChange, onSubmit }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    onSubmit: (value: string) => void;
}): any;
export declare function TaskRunIndicator({ status, launchFailed, t, showLabel }: {
    status?: ExecutionStatus | undefined;
    launchFailed?: boolean;
    t: Translate;
    showLabel?: boolean;
}): import("react").JSX.Element;
/** Render a task occurrence and the controls available in its view. */
export declare function TaskRow(props: {
    task: Task;
    date: string;
    tags: Tag[];
    t: Translate;
    execution?: ExecutionActions | undefined;
    activity?: ActivityState | undefined;
    workspaceLabel?: string;
    selected?: boolean;
    copied?: boolean;
    collapsed?: boolean;
    paired?: string | undefined;
    child?: boolean;
    onPointerDown?: (event: ReactPointerEvent) => void;
    onMenu?: (event: ReactMouseEvent) => void;
    onOpen?: () => void;
    onToggle: () => void;
    onCopy?: () => void;
}): any;
/** Render the shared outline frame for the board controls. */
export declare function Glyph({ children }: {
    children: ReactNode;
}): any;
