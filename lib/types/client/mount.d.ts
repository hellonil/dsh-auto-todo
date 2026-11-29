/** Mount the daily task board and the right-sidebar list. */
import type { Context } from '@deepseek-ai/cordis';
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client';
import { zh } from './locales.ts';
/** Sidebar entry and main panel id. */
export declare const PANEL_ID: MainPanelId;
/** Services required to register the panel. */
export declare const inject: string[];
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        /** Tasks and stats copy. */
        'autoTodo': keyof typeof zh;
    }
}
/**
 * Register the tasks panel for this plugin's lifetime.
 * @param ctx - client plugin context.
 * @returns nothing. Disposing the plugin removes the panel and the dictionaries.
 */
export declare function mountBoard(ctx: Context): void;
