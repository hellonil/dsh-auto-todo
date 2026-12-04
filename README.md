# dsh-auto-todo

English · [简体中文](https://github.com/hellonil/dsh-auto-todo/blob/main/README.zh.md)

Plan must-do and optional work on a daily board, then check off today’s priorities from the DeepSeek Harness sidebar.

![Daily board diagram with a must-do checklist and optional work](https://raw.githubusercontent.com/hellonil/dsh-auto-todo/main/docs/assets/hero.png)

## Quick example

![Auto Todo board in DeepSeek Harness with sample must-do and optional tasks](./docs/assets/screenshots/app-window.webp)

![Auto Todo task editor showing the title, dates, time, and recurrence](./docs/assets/screenshots/feature-closeup.webp)

1. Select **Daily tasks** in the left sidebar to open the dated board.
2. Add a task. Open its details to add a next step, acceptance criteria, a blocker, or a progress entry.
3. Use the right-sidebar checklist to add or complete today’s must-do tasks. Both views share the same board.

**Today's tasks** are scoped to the selected date; the **Inbox** is shared across dates and collapsed by default. Sync brings forward unfinished daily tasks only, and Clear only affects the displayed date's daily tasks. Click a task to open the right-side editor and set P1–P4 priority (P3 by default).

To run a task, click its play button, select a workspace, edit the opening message if needed, and confirm. Auto-Todo starts a new session and shows its status on the task. Right-click the row and choose **Open session** to jump there. Ending the session does not mark the task complete.

## Installation

Install from npm with DSH’s `web` profile.

```sh
dsh plugin --profile web add dsh-auto-todo
```

Alternatively, install the GitHub Release package.

```sh
dsh plugin --profile web add https://github.com/hellonil/dsh-auto-todo/releases/download/v0.1.1/dsh-auto-todo-0.1.1.tgz
```

Supports DeepSeek Harness `0.2.2-rc.5` and `0.2.3-alpha.2`. Open **Plugins** in DSH Web, enable the bundle if needed, and refresh. Disable an older bundle that already provides this feature before enabling this one.

<details>
<summary>Install from a local checkout</summary>

```sh
npm pack
dsh plugin --profile web add ./dsh-auto-todo-0.1.1.tgz
```

</details>

## Data and compatibility

The board is stored on the DSH Host in `data/auto-todo/board.json`, shared by workspaces in the same profile. New profiles start empty unless an existing browser board is imported. If the Host already has a board, its data takes priority.

New tasks use one JSON response from the configured model for the title, start date (today in Asia/Shanghai by default), and priority, with optional notes, existing tags, due date, and an existing DSH session workspace. A title rewrite requires a note and preserves the original wording. An unspecified workspace uses the default. Model failures do not prevent task creation. Manual classification still only adds tags. Automatic suggestions in JEV mode require an endpoint that supports `chat/completions`.

With preference memory enabled, manual changes to a task’s title, notes, tags, start date, due date, priority, workspace, or completion enter one Host queue after a successful save. The first edit opens a fixed five-minute window. Each window produces one background model request, and batches run in order across workspaces. Pending learning is not replayed after a restart.

In **Settings → Memory**, preference memory is enabled by default and uses Markdown at `data/auto-todo/preferences.md` in the Host profile. You can select Hindsight instead to use AutoToDo’s dedicated bank at http://127.0.0.1:9077. All workspaces in the profile use the selected source. Each source keeps its own distilled rules. Turning memory off stops learning and recall and keeps the stored preferences. New tasks read the selected source before enrichment when memory is enabled. Memory errors do not block ordinary enrichment.

<details>
<summary>Agent tools</summary>

Manually prompted main agents can use `auto_todo_list`, `auto_todo_get`, `auto_todo_create`, `auto_todo_update`, and `auto_todo_set_completion`. New tasks default to the global Inbox. Completion updates require a date for daily tasks; Inbox tasks have one shared completion state.

</details>

## Development and license

Install dependencies with `npm install --no-package-lock`, then run `npm run bundle`. No DSH source checkout is required.

[MIT](https://github.com/hellonil/dsh-auto-todo/blob/main/LICENSE).
