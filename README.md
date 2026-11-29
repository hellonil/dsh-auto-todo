---
description: "Daily task board with a right-sidebar checklist, activity statistics, and model-assisted classification."
kind: "package-reference"
---

# dsh-auto-todo

English | [中文](README.zh.md)

## Summary

Daily tasks opens the board from the left sidebar and today's must-do checklist from the right sidebar guide. The board keeps must-do and optional tasks by date, with tags and activity statistics. Workspaces under the same DSH profile share one board stored on the local Host.

## Installation

Use DeepSeek Harness `0.2.3-alpha.2`. Install the GitHub release into the `web` profile.

```sh
dsh plugin --profile web add https://github.com/hellonil/dsh-auto-todo/releases/download/v0.1.0/dsh-auto-todo-0.1.0.tgz
```

To install from a local checkout, run the following from the repository root.

```sh
npm pack
dsh plugin --profile web add ./dsh-auto-todo-0.1.0.tgz
```

Open **Plugins** in the Web interface, enable the bundle if needed, and refresh the page. Disable any older bundle that registers the same feature before enabling this one.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Development](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Open **Daily tasks** from the left sidebar. New tasks added from the board or the right sidebar are saved immediately. The model selected in Settings then automatically adds matching tags from the existing tag list. Click a row to edit a task or choose Classify from its context menu to run classification again. Open Settings to manage tags or choose a classification model. Double-click a tag on the board to edit it directly.

Sync selects the latest source date with unfinished tasks. Open the source date selector to see other dates from newest to oldest. Cancel and Sync stay visible when scrolling.

In the right-sidebar checklist, press Enter in the add field to create a must-do task for today. Added tasks, tag colors, and completion updates appear in both views.

### Agent tools and board import

When you first open Daily tasks after upgrading, the plugin imports the old desktop board into `data/auto-todo/board.json` under the current profile. The original browser snapshot remains available. When the Host already has a board, importing preserves the Host board and the original browser snapshot. A fresh installation starts with an empty board if there is no legacy data.

Open a task to view or edit its background, next step, acceptance criteria, and blocker. The progress timeline shows when each entry was added and whether it came from a person or an agent. Manually prompted main agents can call `auto_todo_list`, `auto_todo_get`, `auto_todo_create`, `auto_todo_update`, and `auto_todo_set_completion`. Creation defaults to the optional column on the current date in Shanghai. Completion always targets a specific date. Once the import finishes, the tools are available with the board closed.

The activity heatmap uses gray for dates without data. As completion rises, blue cells darken in the light theme and lighten in the dark theme.

### Minimal configuration

```yaml
- id: auto-todo
  name: 'dsh-auto-todo'
```

The Web profile supplies the Host model router, credentials service and Client sidebar seats. The plugin has no YAML settings. Its Model settings follow the DSH default by default. Select JEV, enter an API key and save to switch. The same form can fetch available JEV model names, and a blank model uses `jev-latest`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The board, the right-sidebar tab, and the Agent tools all read and write the Host board. A task is visible on dates included by its recurrence, start and due dates, or explicit extra dates, excluding skipped dates. The Host stores model settings in the credentials service and returns only key presence to the Client. Classification adds existing tags and preserves the task's assigned tags and column. A failed request leaves the task unchanged.

| File | Responsibility |
| --- | --- |
| `src/index.ts` | Host APIs, model routes, and credentials |
| `src/host-board.ts` | Profile-local persistence, import, and concurrent writes |
| `src/agent-tools.ts` | Native tools and manual-session checks |
| `src/client/mount.ts` | Shared board, scoped stylesheet, dictionaries, and sidebar registrations |
| `src/client/AutoTodoPage.tsx` | Tasks, stats, dialogs, and drag-and-drop |
| `src/client/board-seed.ts` | Legacy browser snapshot and first-run data |
| `src/client/board-model.ts` | Board records and the edits the page commits |
| `src/client/board-stats.ts` | Rates, streaks, tag and idea readings, and the heatmap |
| `src/client/workspace-board.ts` | Host synchronization and client writes |

</details>

-----

<a id="model-experience"></a>
## Model Experience

### Classification and tag descriptions

#### What the model sees

Classify sends the task title, notes, and the names and descriptions of assigned and candidate tags. DSH returns a JSON array of matching candidate indexes, such as `[0, 2]`. JEV answers one matching question per candidate in a single request using `match` and `skip`. Generate description uses the DSH default model with the tag's name, description, and tagged task titles. Both operations run independently of conversations.

#### Token effect

Automatic or manual classification makes one model request when there are unassigned tags to consider. Generating a tag description also makes one request. Editing, syncing, and viewing statistics make no requests.

#### KV Cache effect

Requests use task or tag text with a fixed instruction and leave conversation context unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- A DSH profile keeps a local board. The board does not sync across devices.
- An open daily or weekday task is scanned a limited number of days ahead when deciding whether a clear deletes it.
- Tasks moved off the board stay in the saved document. The page has no inspiration list.

<a id="dev-note"></a>
## Development

Rebuild the bundled JavaScript with `DSH_SOURCE_ROOT=/absolute/path/to/deepseek-harness pnpm run bundle`. Use a built DSH source checkout matching the target version and install the development dependencies first.

## License

[MIT](LICENSE).
