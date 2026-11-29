import type { ModelActions } from './model-actions.ts';
import type { Translate } from './AutoTodoPage.tsx';
/**
 * Configure the route used for task classification.
 * @param props - model operations and localized copy.
 * @returns the model settings section.
 */
export declare function ModelSettings({ model, t }: {
    model: ModelActions;
    t: Translate;
}): import("react").JSX.Element;
