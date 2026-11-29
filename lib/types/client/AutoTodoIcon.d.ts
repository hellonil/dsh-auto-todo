/** Sidebar glyph for the tasks panel. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
/**
 * Draw the tasks glyph at the size the sidebar requests.
 * @param props - requested edge. The sidebar owns the accessible name.
 * @returns a decorative checklist icon.
 */
export declare function AutoTodoIcon({ size }: Pick<PropsRuntime<'sidebar.panellist'>, 'size'>): import("react").JSX.Element;
