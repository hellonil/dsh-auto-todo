---
description: "每日任务板，提供右侧栏必做清单、活跃统计和模型分类。"
kind: "package-reference"
---

# dsh-auto-todo

[English](README.md) | 中文

## 概述

左侧栏的「每日任务」打开任务板，右侧栏的引导页可打开今日必做清单。任务板按日期管理必做和选做任务，提供标签和活跃统计。当前 DSH 配置的工作区共用一张保存在本机宿主的任务板。

## 安装

使用 DeepSeek Harness `0.2.3-alpha.2`。将 GitHub Release 的安装包添加到 `web` 配置。

```sh
dsh plugin --profile web add https://github.com/hellonil/dsh-auto-todo/releases/download/v0.1.0/dsh-auto-todo-0.1.0.tgz
```

也可以在本仓库的本地检出目录中打包安装。

```sh
npm pack
dsh plugin --profile web add ./dsh-auto-todo-0.1.0.tgz
```

在 Web 界面打开「插件」，按需启用此组合包并刷新页面。如果旧组合包已注册同一功能，请先停用旧组合包。

## 目录

- [使用本包](#use-this-package)
- [实现原理](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

从左侧栏打开「每日任务」。从任务板或右侧栏新增的任务会立即保存，再由「设置」中选定的模型从已有标签中添加匹配项。单击任务行可编辑，右键选择「分类」可重新分类。在「设置」中管理标签或选择分类模型，也可在任务板上双击标签直接编辑。

打开「同步」后，默认选中最近一个有未完成任务的来源日期。点开选择器可按日期倒序查看，滚动时底部的「取消」和「同步」按钮保持可见。

在右侧栏清单的输入框中按回车，可添加今日必做任务。新增任务、标签颜色和完成状态会同步显示在两个界面上。

### Agent 工具和旧任务导入

升级后首次在正式版打开「每日任务」，插件会读取旧看板并一次性导入当前配置下的 `data/auto-todo/board.json`。原有的浏览器快照会保留。若宿主已有看板，导入会保留宿主上的看板和客户端上的旧快照。首次安装时若没有旧数据，会创建空看板。

任务详情可以记录背景、下一步、验收标准、阻塞原因，以及带时间和来源的进展。你主动开启的主 Agent 会话可使用 `auto_todo_list`、`auto_todo_get`、`auto_todo_create`、`auto_todo_update` 和 `auto_todo_set_completion`。工具新增默认使用上海当天的「选做」，完成或取消完成时指定具体日期。导入完成后，关闭看板也可以使用这些工具。

活跃热图用灰色标记没有数据的日期。完成度越高，浅色模式的蓝色格子越深，深色模式的蓝色格子越浅。

### 最小配置

```yaml
- id: auto-todo
  name: 'dsh-auto-todo'
```

Web 配置提供宿主模型路由、凭证服务和客户端侧栏插槽。插件没有 YAML 设置。分类默认跟随 DSH 默认模型。选择 JEV、输入 API Key 并保存即可切换。表单可获取 JEV 模型列表，模型留空时使用 `jev-latest`。

-----

<a id="understand-the-implementation"></a>
## 实现原理

<details>
<summary>实现细节——点击展开</summary>

任务板、右侧栏和 Agent 工具都读写宿主看板。任务显示在开始与截止日期和重复规则覆盖的日期，以及显式加入的日期，已跳过的日期除外。宿主将模型设置保存在凭证服务里，客户端只收到密钥保存状态。分类从标签库添加标签，并保留任务已有的标签和所属列。请求失败时任务保持原样。

| 源码 | 内容 |
| --- | --- |
| `src/index.ts` | 宿主远程接口、模型路由和凭证 |
| `src/host-board.ts` | 配置级持久化、一次性导入和并发写入 |
| `src/agent-tools.ts` | Agent 待办工具和手动会话检查 |
| `src/client/mount.ts` | 共享任务板、插件专属样式表、字典和侧栏注册 |
| `src/client/AutoTodoPage.tsx` | 任务、统计、对话框和拖拽 |
| `src/client/board-seed.ts` | 读取旧浏览器看板和首次使用的数据 |
| `src/client/board-model.ts` | 任务板记录和页面提交的编辑 |
| `src/client/board-stats.ts` | 完成率、连续天数、标签和灵感读数、热力图 |
| `src/client/workspace-board.ts` | 同步宿主看板和提交界面操作 |

</details>

-----

<a id="model-experience"></a>
## 模型体验

### 分类和标签描述

#### 模型看到的内容

分类发送任务标题、说明，以及已选标签和候选标签的名称与描述。DSH 返回匹配的候选标签索引数组，例如 `[0, 2]`。JEV 在一次请求中分别用 `match` 和 `skip` 表示每个候选标签是否匹配。生成标签描述时，DSH 默认模型收到标签名称、已有描述和关联任务的标题。两项操作独立于会话运行。

#### Token 影响

自动或手动分类有未添加的候选标签时会发起一次模型请求。生成标签描述也会发起一次请求。编辑、同步和查看统计不会发起请求。

#### KV Cache 影响

请求使用任务或标签文本和固定指令，不改变会话上下文。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 同一 DSH 配置的看板保存在本机。它不会在设备之间同步。
- 清空一天时，开放的每日或工作日任务只向前扫描有限天数，用来决定要不要删掉整条记录。
- 从任务板上移走的任务仍留在保存的文档里。页面没有灵感列表。

<a id="dev-note"></a>
## 开发

先安装开发依赖，再使用 `DSH_SOURCE_ROOT=/absolute/path/to/deepseek-harness pnpm run bundle` 重新构建 JavaScript。`DSH_SOURCE_ROOT` 指向同一目标版本且已经构建的 DSH 源码检出目录。

## 许可证

[MIT](LICENSE)。
