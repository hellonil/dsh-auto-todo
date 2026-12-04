/**
 * Task board records and the edits the tasks page commits.
 * Must-do tasks are dated; inbox tasks are always visible and have one shared
 * completion state. Groups are a single level of rows in one column.
 */
/** Must-do or global inbox column (`optional` is the persisted key). */
export type Column = 'must' | 'optional';
/** Repeat rule stored on a task. */
export type Recurrence = 'none' | 'daily' | 'weekday';
export declare const PRIORITIES: readonly ["P1", "P2", "P3", "P4"];
export type Priority = typeof PRIORITIES[number];
export declare const DEFAULT_PRIORITY: Priority;
export interface TaskRun {
    requestId: string;
    workspaceId: string;
    sessionId?: string;
    startedAt?: number;
    status: 'starting' | 'submitted' | 'failed' | 'uncertain';
}
/** Named swatch. Imported boards may store a hex color instead. */
export type TagColor = 'white' | 'orange' | 'amber' | 'green' | 'cyan' | 'blue' | 'violet' | 'pink' | 'red';
/** One label chip. */
export interface Tag {
    /** Stable id. */
    id: string;
    /** Chip text. */
    name: string;
    /** Named swatch, or a `#rrggbb` fill copied from another board. */
    color: string;
    /** Tooltip text. Empty when the tag has no description. */
    description: string;
    /** Kept on the bar even on days that have no task using it. */
    pinned: boolean;
}
/** One note card on a task. */
export interface Note {
    /** Stable id. */
    id: string;
    /** Note body. The first line may be the human or AI marker. */
    text: string;
}
/** Information needed to resume work on a task. */
export interface TaskDetails {
    background?: string;
    nextStep?: string;
    acceptanceCriteria?: string;
    blockedReason?: string;
}
/** An append-only observation about work on a task. */
export interface TaskProgress {
    at: number;
    source: 'human' | 'agent';
    text: string;
}
/** One task, possibly visible on many dates. */
export interface Task {
    /** Stable id. */
    id: string;
    workspaceId?: string | null;
    /** Row title. */
    title: string;
    /** Column that holds the row. */
    column: Column;
    /** First date the range covers, `YYYY-MM-DD`. */
    start: string;
    /** Last date the range covers. Null keeps a non-repeating task on `start` only. */
    due: string | null;
    /** Clock time `HH:mm`, or null when the task has no time. */
    time: string | null;
    /** How the range repeats. */
    recurrence: Recurrence;
    /** Tags attached to the task. */
    tagIds: string[];
    /** Note cards, in display order. */
    notes: Note[];
    /** Dates on which the must-do occurrences are checked. */
    completedDates: string[];
    /** Actual completion date of the single inbox occurrence; omitted on legacy tasks. */
    inboxCompletedOn?: string | null;
    /** Omitted on legacy tasks, which use P3. */
    priority?: Priority;
    runs?: Record<string, TaskRun>;
    /** Dates removed from an otherwise visible span. */
    skippedDates: string[];
    /** Dates added by sync that the range itself does not cover. */
    extraDates: string[];
    /** Position among siblings. */
    order: number;
    /** Owning group, or null when the task is a top-level row. */
    groupId: string | null;
    /** Epoch milliseconds when the task was added. */
    createdAt: number;
    /** Host transaction that last changed this task. Legacy tasks start at zero. */
    revision?: number;
    details?: TaskDetails;
    progress?: TaskProgress[];
}
/** A single-level group of tasks in one column. */
export interface Group {
    /** Stable id. */
    id: string;
    /** Group title. Empty until the user names it. */
    title: string;
    /** Column that holds the frame. */
    column: Column;
    /** Position among top-level rows in the column. */
    order: number;
}
/** A task moved off the board onto the inspiration list. */
export interface Inspiration {
    /** Stable id. */
    id: string;
    /** Original task title. */
    title: string;
    /** Note text captured at the move. */
    body: string;
    /** Normal items stay on the list. Archived items stay out of the active list. */
    status: 'normal' | 'archived';
    /** Epoch milliseconds when the task was moved. */
    movedAt: number;
}
/** Persisted board. */
export interface Board {
    /** Schema generation. Any other value is discarded. */
    version: 1;
    /** Id counter. */
    seq: number;
    /** Date the tasks page is showing. */
    viewedDate: string;
    /** Saved column-list height in pixels. */
    listHeight: number;
    /** Tasks. */
    tasks: Task[];
    /** Groups. */
    groups: Group[];
    /** Tags. */
    tags: Tag[];
    /** Inspiration items. */
    inspiration: Inspiration[];
}
/** Row dragged across the board. */
export interface DragSubject {
    /** Task row or whole group frame. */
    kind: 'task' | 'group';
    /** Row id. */
    id: string;
}
/** Where a drag may land. Indexes exclude the dragged row. */
export type DropTarget = {
    kind: 'insert';
    column: Column;
    index: number;
} | {
    kind: 'append';
    column: Column;
} | {
    kind: 'child';
    groupId: string;
    index: number;
} | {
    kind: 'pair';
    taskId: string;
} | {
    kind: 'join';
    groupId: string;
};
/** One top-level row after filtering. */
export type BoardRow = {
    kind: 'task';
    task: Task;
} | {
    kind: 'group';
    group: Group;
    tasks: Task[];
};
/** Fields the editor writes through. */
export interface TaskPatch {
    workspaceId?: string | null;
    column?: Column;
    priority?: Priority;
    tagIds?: string[];
    details?: TaskDetails;
    progressEntry?: string;
    /** Replacement title. */
    title?: string;
    /** Replacement start date. */
    start?: string;
    /** Replacement due date, or null to clear it. */
    due?: string | null;
    /** Replacement clock time, or null to clear it. */
    time?: string | null;
    /** Replacement repeat rule. */
    recurrence?: Recurrence;
}
/** First line that marks an AI task and shows copy. */
export declare const AI_NOTE = "AI\u4EFB\u52A1";
/** Swatches whose chips use dark text. */
export declare const DARK_INK: readonly TagColor[];
export declare const BOARD_TIME_ZONE = "Asia/Shanghai";
/** Calendar date used by the board and task tools. */
export declare function boardDate(time?: number): string;
/**
 * Build an empty board viewing `viewedDate`.
 * @param viewedDate - date the page opens on.
 * @returns an empty version-1 board.
 */
export declare function emptyBoard(viewedDate: string): Board;
/**
 * Report whether a value is a version-1 board.
 * @param value - persisted or in-memory value.
 * @returns true when the board arrays and version are present.
 */
export declare function isBoard(value: Partial<Board> | null | undefined): value is Board;
/**
 * Format a local calendar date.
 * @param time - epoch milliseconds.
 * @returns `YYYY-MM-DD` in the local timezone.
 */
export declare function isoDate(time: number): string;
/**
 * Shift a calendar date by whole days.
 * @param iso - `YYYY-MM-DD`.
 * @param days - day delta. Negative moves earlier.
 * @returns the shifted date.
 */
export declare function addDays(iso: string, days: number): string;
/**
 * Weekday index for a calendar date.
 * @param iso - `YYYY-MM-DD`.
 * @returns `0` for Sunday through `6` for Saturday.
 */
export declare function weekdayIndex(iso: string): number;
/**
 * Report whether a date falls on Saturday or Sunday.
 * @param iso - `YYYY-MM-DD`.
 * @returns true on a weekend.
 */
export declare function isWeekend(iso: string): boolean;
/**
 * Sunday that begins the week containing `iso`.
 * @param iso - `YYYY-MM-DD`.
 * @returns that Sunday.
 */
export declare function weekStart(iso: string): string;
/**
 * Report whether movement from the pointer-down point counts as a drag.
 * @param dx - horizontal pixels.
 * @param dy - vertical pixels.
 * @returns true once the pointer has moved more than 6px.
 */
export declare function passedDragThreshold(dx: number, dy: number): boolean;
/**
 * Classify a pointer position inside a row.
 * @param offset - pixels from the row's top.
 * @param size - row height in pixels.
 * @returns the edge band, or the middle band that can form a group.
 */
export declare function pointerBand(offset: number, size: number): 'before' | 'after' | 'middle';
/**
 * Insertion index among rows that will remain after the dragged row leaves.
 * @param ids - current row ids, dragged row included.
 * @param draggedId - row being moved.
 * @param targetId - row whose edge is the target.
 * @param edge - which edge of the target receives the row.
 * @returns an index in the list that no longer contains `draggedId`.
 */
export declare function edgeIndex(ids: readonly string[], draggedId: string, targetId: string, edge: 'before' | 'after'): number;
/**
 * Clamp the task-list height to the viewport budget.
 * @param height - proposed height in pixels.
 * @param viewport - window height in pixels.
 * @returns a height between 80px and about 70% of the window.
 */
export declare function clampListHeight(height: number, viewport: number): number;
/**
 * Report whether a task is shown on a date.
 * @param task - task record.
 * @param iso - `YYYY-MM-DD`.
 * @returns true when that date still shows the task.
 */
export declare function visibleOn(task: Task, iso: string): boolean;
/** The assigned priority, including legacy tasks without an explicit value. */
export declare function taskPriority(task: Task): Priority;
/** The intentionally separate, once-per-task inbox completion date. */
export declare function inboxCompletionDate(task: Task): string | null;
export declare function isTaskCompleted(task: Task, date: string): boolean;
export declare function taskRunKey(task: Task, date: string): string;
export declare function getTaskRun(task: Task, date: string): TaskRun | undefined;
/**
 * Report whether deleting the date would remove the task entirely.
 * @param task - task record.
 * @param iso - date being cleared.
 * @returns true when no other date still shows the task.
 */
export declare function livesOnlyOn(task: Task, iso: string): boolean;
/**
 * Add a task at the top of a column.
 * @param board - board draft.
 * @param column - destination column.
 * @param title - raw title. Blank titles are ignored.
 * @param date - start date.
 * @param tagIds - tags to copy onto the task.
 * @param now - creation time in epoch milliseconds.
 * @returns the new id, or null when the title is blank.
 */
export declare function addTask(board: Board, column: Column, title: string, date: string, tagIds: readonly string[], now: number): string | null;
/**
 * Check or uncheck one must-do occurrence, or the shared inbox task.
 * @param board - board draft.
 * @param id - task id.
 * @param date - date being toggled.
 * @param done - checked state to store.
 * @param today - actual Shanghai date for inbox completions.
 * @returns nothing.
 */
export declare function setCompleted(board: Board, id: string, date: string, done: boolean, today?: string): void;
/**
 * Write editor fields that keep the start on or before the due date.
 * @param board - board draft.
 * @param id - task id.
 * @param patch - fields to write. Invalid date pairs are left unchanged.
 * @returns nothing.
 */
export declare function updateTask(board: Board, id: string, patch: TaskPatch, progress?: {
    source: TaskProgress['source'];
    now: number;
    date?: string;
}): void;
/**
 * Add a note card.
 * @param board - board draft.
 * @param taskId - task id.
 * @param text - note body. Blank notes are ignored.
 * @returns nothing.
 */
export declare function addNote(board: Board, taskId: string, text: string): void;
/**
 * Replace a note body.
 * @param board - board draft.
 * @param taskId - task id.
 * @param noteId - note id.
 * @param text - next body. Blank text deletes the note.
 * @returns nothing.
 */
export declare function updateNote(board: Board, taskId: string, noteId: string, text: string): void;
/**
 * Remove a note card.
 * @param board - board draft.
 * @param taskId - task id.
 * @param noteId - note id.
 * @returns nothing.
 */
export declare function deleteNote(board: Board, taskId: string, noteId: string): void;
/**
 * Attach or detach one tag.
 * @param board - board draft.
 * @param taskId - task id.
 * @param tagId - tag id.
 * @returns nothing.
 */
export declare function toggleTaskTag(board: Board, taskId: string, tagId: string): void;
/**
 * Create or replace a tag.
 * @param board - board draft.
 * @param tag - tag fields. `id` empty creates a tag. Blank names are ignored.
 * @returns the tag id, or null when the name is blank.
 */
export declare function saveTag(board: Board, tag: Omit<Tag, 'id' | 'pinned'> & {
    id?: string;
}): string | null;
/**
 * Delete a tag and detach it from tasks.
 * @param board - board draft.
 * @param tagId - tag id.
 * @returns nothing.
 */
export declare function deleteTag(board: Board, tagId: string): void;
/**
 * Pin or unpin a tag.
 * @param board - board draft.
 * @param tagId - tag id.
 * @returns nothing.
 */
export declare function togglePin(board: Board, tagId: string): void;
/**
 * Remove a task and leave a one-member group as a plain row.
 * @param board - board draft.
 * @param id - task id.
 * @returns nothing.
 */
export declare function deleteTask(board: Board, id: string): void;
/**
 * Move a task onto the inspiration list.
 * @param board - board draft.
 * @param id - task id.
 * @param now - move time in epoch milliseconds.
 * @returns nothing.
 */
export declare function moveToInspiration(board: Board, id: string, now: number): void;
/**
 * Archive or restore an inspiration item.
 * @param board - board draft.
 * @param id - inspiration id.
 * @param status - next status.
 * @returns nothing.
 */
export declare function setInspirationStatus(board: Board, id: string, status: Inspiration['status']): void;
/**
 * Append existing tags to a task, preserving its existing assignments.
 * @param board - board draft.
 * @param id - task id.
 * @param tagIds - tags to add. Deleted or already assigned ids have no effect.
 * @returns nothing.
 */
export declare function addTaskTags(board: Board, id: string, tagIds: readonly string[]): void;
/**
 * Land unfinished tasks from one date onto another, keeping the same records.
 * @param board - board draft.
 * @param source - date the unfinished tasks are taken from.
 * @param target - date they should also appear on.
 * @returns nothing.
 */
export declare function syncDay(board: Board, source: string, target: string): void;
/**
 * Clear one date. Single-day tasks disappear. Spanning tasks skip that date.
 * @param board - board draft.
 * @param date - date being cleared.
 * @returns nothing.
 */
export declare function clearDay(board: Board, date: string): void;
/**
 * Rename a group. A blank name is ignored.
 * @param board - board draft.
 * @param id - group id.
 * @param title - next title.
 * @returns nothing.
 */
export declare function renameGroup(board: Board, id: string, title: string): void;
/**
 * Dissolve a group and leave its tasks in order at the frame's position.
 * @param board - board draft.
 * @param id - group id.
 * @returns nothing.
 */
export declare function dissolveGroup(board: Board, id: string): void;
/**
 * Move a row to a drop target.
 * @param board - board draft.
 * @param subject - dragged row.
 * @param target - drop target. Group frames only move among top-level slots.
 * @returns nothing.
 */
export declare function applyDrop(board: Board, subject: DragSubject, target: DropTarget, date?: string): void;
/**
 * Change the date the page is showing.
 * @param board - board draft.
 * @param date - next date.
 * @returns nothing.
 */
export declare function setViewedDate(board: Board, date: string): void;
/**
 * Store the list height.
 * @param board - board draft.
 * @param height - height in pixels.
 * @param viewport - window height in pixels.
 * @returns nothing.
 */
export declare function setListHeight(board: Board, height: number, viewport: number): void;
/**
 * Replace the board with an empty one viewing today.
 * @param board - board draft.
 * @param today - date to show.
 * @returns nothing.
 */
export declare function resetBoard(board: Board, today: string): void;
/**
 * Visible top-level rows for one column.
 * @param board - board.
 * @param column - column.
 * @param date - date being shown.
 * @param tagIds - tags that filter the column. An empty list shows every row.
 * @returns rows, keeping a whole group when any child matches.
 */
export declare function rowsFor(board: Board, column: Column, date: string, tagIds: readonly string[]): BoardRow[];
/**
 * Empty-column copy for the current filter.
 * @param board - board.
 * @param column - column.
 * @param date - date being shown.
 * @param tagIds - active tag filter.
 * @returns `empty` when the column has no tasks that day, `filtered` when the filter hides them, or null.
 */
export declare function columnNotice(board: Board, column: Column, date: string, tagIds: readonly string[]): 'empty' | 'filtered' | null;
/**
 * Tags that occupy the bar on a date.
 * @param board - board.
 * @param date - date being shown.
 * @returns pinned tags and tags used by a visible task, in list order.
 */
export declare function barTags(board: Board, date: string): Tag[];
/**
 * Count unfinished tasks visible on a date.
 * @param board - board.
 * @param date - date.
 * @returns the unfinished count.
 */
export declare function unfinishedCount(board: Board, date: string): number;
/**
 * Dates other than the one being viewed that still have unfinished tasks.
 * @param board - board.
 * @param viewed - date being viewed.
 * @param today - today's date, used as the far end when no due date is later.
 * @returns dates and their unfinished counts, earliest first.
 */
export declare function unfinishedDays(board: Board, viewed: string, today: string): Array<{
    date: string;
    count: number;
}>;
/**
 * Must-do completion for one date.
 * @param board - board.
 * @param date - date.
 * @returns checked and visible must-do counts.
 */
export declare function mustOn(board: Board, date: string): {
    done: number;
    total: number;
};
/**
 * Note lines in card order.
 * @param task - task.
 * @returns lines, split on newlines.
 */
export declare function noteLines(task: Task): string[];
/**
 * Text copied for an AI task, excluding the marker line.
 * @param task - task.
 * @returns the body under the marker, or an empty string when the marker is absent.
 */
export declare function copyBody(task: Task): string;
/** One slice of a title, with time phrases marked. */
export interface TextSpan {
    /** Slice text. */
    text: string;
    /** Whether the slice is a recognized time phrase. */
    time: boolean;
}
/**
 * Split a title around recognized time phrases.
 * @param title - task title.
 * @returns ordered slices covering the whole title.
 */
export declare function timeSpans(title: string): TextSpan[];
/**
 * Whole days between two epoch times, truncated toward zero.
 * @param later - later epoch milliseconds.
 * @param earlier - earlier epoch milliseconds.
 * @returns the truncated day count.
 */
export declare function elapsedDays(later: number, earlier: number): number;
