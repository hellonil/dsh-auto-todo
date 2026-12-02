# dsh-auto-todo

[English](https://github.com/hellonil/dsh-auto-todo#readme) · 简体中文

在每日任务板上规划必做和选做事项，再从 DeepSeek Harness 侧栏勾选今天的重点。

![每日任务板示意图，包含必做清单和选做事项](https://raw.githubusercontent.com/hellonil/dsh-auto-todo/main/docs/assets/hero.png)

## 使用示例

![DeepSeek Harness 完整窗口，展示含演示事项的必做和选做清单](./docs/assets/screenshots/app-window.webp)

![Auto Todo 任务编辑特写，显示名称、日期、时刻和周期](./docs/assets/screenshots/feature-closeup.webp)

1. 在左侧栏打开「每日任务」，进入按日期组织的看板。
2. 新增一项任务。打开详情，可以填写下一步、验收标准、阻塞原因或进展。
3. 从右侧栏新增或勾选今天的必做任务。侧栏和看板会同步更新。

「今日任务」按日期显示；「收集箱」跨日期共享，默认折叠。同步只带入来源日期未完成的今日任务；清空只影响当前浏览日期的今日任务。点击任务打开右侧编辑抽屉，设置 P1–P4 优先级（默认 P3）。

点击任务行最右侧的播放按钮，选择工作区、按需编辑首条消息，再点「执行」。插件新建会话并在任务行显示状态；右键选择「打开会话」即可跳转。会话结束不会自动勾选任务。

## 安装

通过 npm 安装到 DSH 的 `web` 配置。

```sh
dsh plugin --profile web add dsh-auto-todo
```

也可以安装 GitHub Release 安装包。

```sh
dsh plugin --profile web add https://github.com/hellonil/dsh-auto-todo/releases/download/v0.1.1/dsh-auto-todo-0.1.1.tgz
```

支持 DeepSeek Harness `0.2.2-rc.5` 和 `0.2.3-alpha.2`。在 DSH Web 的「插件」中按需启用组合包，然后刷新页面。若旧组合包已提供同一功能，请先停用旧组合包。

<details>
<summary>从本地检出安装</summary>

```sh
npm pack
dsh plugin --profile web add ./dsh-auto-todo-0.1.1.tgz
```

</details>

## 数据与兼容性

任务板保存在 DSH 宿主的 `data/auto-todo/board.json`，供同一配置下的工作区共享。首次使用会创建空看板，已有浏览器看板可导入。若宿主已有数据，则优先使用宿主看板。

自动或手动分类会向所选模型提供商发送任务文本和候选标签说明。可以使用 DSH 默认模型，也可以在看板设置里配置 JEV。编辑任务和查看活跃统计使用本地看板。

<details>
<summary>Agent 工具</summary>

你主动打开的主 Agent 会话可用 `auto_todo_list`、`auto_todo_get`、`auto_todo_create`、`auto_todo_update` 和 `auto_todo_set_completion`。新增任务默认放入全局收集箱；更新今日任务的完成状态时须指定具体日期，收集箱则只保存一个完成状态。

</details>

## 开发与许可

安装开发依赖，使用 `DSH_SOURCE_ROOT=/absolute/path/to/deepseek-harness pnpm run bundle` 构建。`DSH_SOURCE_ROOT` 指向同版本且已构建的 DSH 源码检出目录。

[MIT](https://github.com/hellonil/dsh-auto-todo/blob/main/LICENSE).
