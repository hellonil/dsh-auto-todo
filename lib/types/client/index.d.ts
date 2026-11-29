/** Client entry for daily tasks and model operations. */
import type { Context } from '@deepseek-ai/cordis';
export { inject } from './mount.ts';
/**
 * Mount the model API and both daily task views.
 * @param ctx - client plugin context.
 * @returns the model API disposer.
 */
export declare function apply(ctx: Context): Promise<() => Promise<void>>;
