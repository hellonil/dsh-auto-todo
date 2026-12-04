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

新建任务时，所选模型用一份 JSON 返回任务名称、开始日（默认北京时间今天）和优先级，可补充说明、已有标签、截止日期及现有 DSH 会话工作区。改写名称时必须附说明，原文也会保留。未指定工作区时使用默认工作区。模型失败不影响任务创建，手动分类仍只添加标签。使用 JEV 自动补全时，端点须支持 `chat/completions`。

开启偏好记忆后，手动修改任务名称、说明、标签、开始日、截止日、优先级、工作区或完成状态，实际保存的变更才会进入宿主的同一个队列。首条变更开启固定五分钟窗口，每个窗口合并成一次后台模型请求，跨工作区按批次顺序处理。宿主重启不补跑待处理事件。

**设置 → 记忆** 默认开启偏好记忆，使用宿主 profile 中的 Markdown 文件 `data/auto-todo/preferences.md`。也可选择本机 Hindsight（http://127.0.0.1:9077）的 AutoToDo 专用记忆库。同一 profile 的工作区共享所选来源，两种来源各自保存提炼后的偏好。关闭记忆会停止学习和召回，并保留已有数据。开启时，新建任务先读取所选来源再调用补全模型。记忆故障时，普通补全照常进行。

<details>
<summary>Agent 工具</summary>

你主动打开的主 Agent 会话可用 `auto_todo_list`、`auto_todo_get`、`auto_todo_create`、`auto_todo_update` 和 `auto_todo_set_completion`。新增任务默认放入全局收集箱；更新今日任务的完成状态时须指定具体日期，收集箱则只保存一个完成状态。

</details>

## 开发与许可

运行 `npm install --no-package-lock` 安装开发依赖，再运行 `npm run bundle` 构建。无需检出 DSH 源码。

[MIT](https://github.com/hellonil/dsh-auto-todo/blob/main/LICENSE).
