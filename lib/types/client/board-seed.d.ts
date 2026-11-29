/** Storage key shared with the legacy browser board. */
export declare const BOARD_STORAGE_KEY = "dsh.auto-todo.board";
/** Capture the browser board before either panel starts loading workspace state. */
export declare function captureBoardImport(): (initialize: boolean) => string | null;
