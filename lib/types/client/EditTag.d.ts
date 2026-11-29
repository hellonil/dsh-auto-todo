import type { Board } from './board-model.ts';
import type { BoardActions } from './board-store.ts';
import type { ModelActions } from './model-actions.ts';
import type { Translate } from './AutoTodoPage.tsx';
/** Editable tag fields, with an id for an existing tag. */
export interface TagDraft {
    id?: string;
    name: string;
    description: string;
    color: string;
}
/**
 * Edit a tag's name, description and color in a DSH dialog.
 * @param props - draft, saved board, write operations and localized copy.
 * @returns the tag dialog.
 */
export declare function EditTag({ initial, board, t, actions, model, onClose, onDelete }: {
    initial: TagDraft;
    board: Board;
    t: Translate;
    actions: BoardActions;
    model: ModelActions;
    onClose: () => void;
    onDelete: (id: string) => void;
}): import("react").JSX.Element;
