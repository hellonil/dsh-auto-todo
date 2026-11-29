import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots';
import { type AutoTodoInjected } from './AutoTodoPage.tsx';
import { type TodayMustInjected } from './TodayMust.tsx';
import type { WorkspaceBoard } from './workspace-board.ts';
export interface WorkspaceSyncInjected {
    activate: () => () => void;
    retrySync: WorkspaceBoard['retry'];
    hooks: {
        syncState: WorkspaceBoard['status'];
    };
}
export declare function WorkspaceMain({ activate, retrySync, useSyncState, ...props }: InjectFace<AutoTodoInjected & WorkspaceSyncInjected> & PropsLocale<'autoTodo'>): import("react").JSX.Element;
export declare function WorkspaceSidebar({ activate, retrySync, useSyncState, ...props }: InjectFace<TodayMustInjected & WorkspaceSyncInjected> & PropsLocale<'autoTodo'>): import("react").JSX.Element;
