import { type Board } from './client/board-model.ts';
/** Format used by the original LocalStorage board and the new host board. */
export declare function decodeBoard(value: unknown): Board;
/** Parse RPC input before acquiring the write lock. */
export declare function decodeBoardOperation(json: string, hasWorkspace?: (id: string) => boolean): (draft: Board) => string | null | void;
