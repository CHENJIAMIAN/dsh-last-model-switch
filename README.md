# dsh-last-model-switch

[English](README.en.md) | 简体中文

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的输入框加一个**「上一个模型」按钮**：点一下切回当前会话上一个使用的模型，再点一下又切回来；两个最近使用的模型之间来回打转，并各自恢复上次的思考档位。

按钮上直接显示要切回去的模型名，左边是回转箭头：

`↶ GLM-5.4` → 点一下 → `↶ GPT-6.2 Sol` → 点一下 → `↶ GLM-5.4` → …

![输入框工具行里的上一个模型按钮](assets/screenshot-1.png)

## 它怎么记「上一个模型」

- 每个会话单独记：只有当前会话里换过模型，才有「上一个」可切。
- 只在**模型或提供方**变化时更新；只改思考档位不算换模型，不会把「上一个」冲掉。
- 每个模型最近一次**显式选择**的思考档位也会被记住，切回该模型时一并恢复；如果那个档位已不存在，就退回模型默认档位。
- 记录保存在浏览器 `localStorage` 里，刷新页面后仍能切回上一个模型。
- 切回后，「上一个」自动变成你刚刚离开的模型——所以可以反复点着来回切。

## 用法

| 操作 | 结果 |
| --- | --- |
| 点一下按钮 | 切回上一个模型，并恢复它上次使用的思考档位 |
| 再点一下 | 切回刚才那个模型（连同它的思考档位） |

悬停提示会写出「点一下切回上一个模型：xxx（再点一下切回来）」。

## 和模型菜单是同一份状态

读写的是内置模型菜单用的那份「每会话模型目录」，提交走同一个 `session.selectModel`。所以：

- 这里切了，模型菜单和输入框上的模型名会跟着变，反之亦然；
- 在模型菜单里手动换模型，也会被记成「上一个」；
- 选择失败时保留当前模型，按钮提示里显示失败原因。

## 装

已发布到 npm：`dsh-last-model-switch@1.0.1`。三种装法任选：

```powershell
# 1) 直接装 npm 包（推荐）
plugin_manager install_bundle --target dsh-last-model-switch@1.0.1

# 2) 插件市场 / Discover 里搜「上一个模型」

# 3) 想改代码就装本地目录（会以 link 方式挂上，改完热更新）
plugin_manager install_bundle --target D:\GithubRepository\dsh-last-model-switch
```

也可以走命令行：

```powershell
dsh plugin --profile desktop add dsh-last-model-switch@1.0.1
```

装完**刷新一次页面**（浏览器半区是纯 JS，没有构建步骤）。

## 何时按钮不显示

这是刻意设计的，不是故障：

- 当前会话还没有换过模型（没有「上一个」）；
- 「被动子代理（addressed subagent）」会话——那种会话不允许改模型路由；
- 上一个模型已经从模型目录里消失——按钮仍显示但置灰，悬停提示说明不可用；
- 正在切换模型时按钮置灰，避免连点。

## 怎么实现的

纯前端 bundle，没有 Host 端逻辑、不新增会话事件类型：

- 在 `conversation.input.left` 槽位注册一个 React 组件作为按钮（`order: 7`，紧挨着 `dsh-effort-cycle` 的 `order: 6`）；
- 通过内置 `@deepseek-ai/dsh-client-ui-model-selection` 的 `ctx.modelDirectories.directoryFor(sessionId)` 读出当前会话的模型目录，订阅同一份 store，记下每次模型变化前的选择；
- 点击时调用同一目录的 `select({ provider, model, reasoningEffort? })`，即 `session.selectModel`；
- 「上一个模型」和每个模型的思考档位存在 `localStorage`（键前缀 `dsh-last-model-switch:v1:`），按会话隔离。

样式只用 DSH 主题变量（`--dsw-alias-*`），跟随明暗主题。

## 限制

- 只在 Web GUI 的输入框工具行出现；终端 / 无头场景没有它。
- 依赖内置 `dsh-client-ui-model-selection`；该包不在的 profile 里按钮不注册（不会报错崩页面）。
- 只记最近两个模型（A ↔ B 来回切），不保留更早的历史栈。
- 不发网络请求、不读文件、不采集任何数据。

## 兼容性

`engines.dsh` 声明为 `>=0.2.2-rc.5 <0.5.0`（覆盖 DSH 0.4.x；0.4.1-alpha.1 下已核对所用 `conversation.input.left`、`modelDirectories`、`session.selectModel` 仍在）。

### 验证状态（如实说明）

- ✅ 语法：`client.js` / `index.js` 通过 `node --check`；`package.json` 与两个 locale 是合法 JSON。
- ✅ 标识一致：包名、`cordis.patch.yml` 的 id、`client.js` 的模块 id 与槽位 id 四处一致。
- ✅ 单元测试：`node --test test/plugin.test.mjs` 4 项全过（来回切换与档位恢复、仅改档位不动历史、刷新后持久化、子代理隐藏、目标不可用置灰、失败提示）。
- ✅ 安装：已在本机 `desktop` profile 通过 `plugin_manager install_bundle` 安装（`application: applied`，`enabled: true`，v1.0.0）。
- ✅ 界面实机验证（2026-12-29，DSH 0.2.3-alpha.2 / desktop profile）：新建空白会话默认模型 deepseek-v4-1-flash · routing group（Off），在模型菜单切到 GLM-5.4 · 智谱GLM-国际 后，输入框工具行出现「上一个模型：deepseek-v4-1-flash · routing group」按钮；点击后模型切回 deepseek-v4-1-flash · routing group、推理档位恢复 Off，按钮文字变为指向 GLM-5.4 · 智谱GLM-国际。

## 许可

[MIT](LICENSE)
