# Strli Agent 文档

Strli Agent 是一个基于终端的 AI 编程助手，将强大的大语言模型能力直接带入你的命令行。用于理解代码、自动化任务、构建工作流，并结合你的本地项目上下文。

## 安装

```bash
npm install -g @strli/strli-agent
```

## 快速开始

- **[快速入门](./get-started/index.md):** 你的第一个 Strli Agent 会话
- **[安装指南](./get-started/installation.md):** 如何在你的系统上安装 Strli Agent
- **[认证配置](./get-started/authentication.md):** 个人和企业账号的设置说明
- **[CLI 速查表](./cli/cli-reference.md):** 常用命令和选项快速参考

## 使用 Strli Agent

面向日常开发工作流的用户指南和教程。

- **[文件管理](./cli/tutorials/file-management.md):** 如何操作本地文件和目录
- **[Agent 技能入门](./cli/tutorials/skills-getting-started.md):** 专业技能的使用入门
- **[上下文与记忆管理](./cli/tutorials/memory-management.md):** 管理持久化指令和事实
- **[执行 Shell 命令](./cli/tutorials/shell-commands.md):** 安全执行系统命令
- **[会话与历史管理](./cli/tutorials/session-management.md):** 恢复、管理和倒放对话
- **[任务规划与 Todos](./cli/tutorials/task-planning.md):** 使用 todos 处理复杂工作流
- **[网络搜索与获取](./cli/tutorials/web-tools.md):** 从网络搜索和获取内容
- **[搭建 MCP 服务器](./cli/tutorials/mcp-setup.md):** 设置 MCP 服务器
- **[自动化任务](./cli/tutorials/automation.md):** 任务自动化

## 核心功能

每个能力的技术文档。

- **[扩展系统](./extensions/index.md):** 使用新工具和能力扩展 Strli Agent
- **[Agent 技能](./cli/skills.md):** 使用专业代理处理特定任务
- **[检查点](./cli/checkpointing.md):** 自动会话快照
- **[Headless 模式](./cli/headless.md):** 编程化和脚本接口
- **[钩子系统](./hooks/index.md):** 用脚本自定义 Strli Agent 行为
- **[IDE 集成](./ide-integration/index.md):** 将 Strli Agent 与你喜爱的 IDE 集成
- **[MCP 服务器](./tools/mcp-server.md):** 连接和使用远程代理
- **[模型路由](./cli/model-routing.md):** 自动故障转移和弹性
- **[模型选择](./cli/model.md):** 为需求选择最佳模型
- **[计划模式 🔬](./cli/plan-mode.md):** 使用安全的只读模式规划复杂变更
- **[子代理 🔬](./core/subagents.md):** 使用专业代理处理特定任务
- **[远程子代理 🔬](./core/remote-agents.md):** 连接和使用远程代理
- **[倒带](./cli/rewind.md):** 倒放和重放会话
- **[沙箱](./cli/sandbox.md):** 隔离工具执行
- **[设置](./cli/settings.md):** 完整配置参考
- **[遥测](./cli/telemetry.md):** 使用和性能指标详情
- **[Token 缓存](./cli/token-caching.md):** 性能优化

## 配置

Strli Agent 的设置和自定义选项。

- **[自定义命令](./cli/custom-commands.md):** 个性化快捷方式
- **[企业配置](./cli/enterprise.md):** 专业环境控制
- **[忽略文件 (.strliignore)](./cli/strli-ignore.md):** 排除模式参考
- **[模型配置](./cli/generation-settings.md):** 微调生成参数如 temperature 和 thinking budget
- **[项目上下文 (STRLI.md)](./cli/strli-md.md):** 上下文文件的技术层级
- **[系统提示词覆盖](./cli/system-prompt.md):** 指令替换逻辑
- **[主题](./cli/themes.md):** UI 个性化技术指南
- **[受信任文件夹](./cli/trusted-folders.md):** 安全权限逻辑

## 参考文档

深度技术文档和 API 规范。

- **[命令参考](./reference/commands.md):** 详细斜杠命令指南
- **[配置参考](./reference/configuration.md):** 设置和环境变量
- **[键盘快捷键](./reference/keyboard-shortcuts.md):** 生产力技巧
- **[记忆导入处理器](./reference/memport.md):** Strli Agent 如何从各种来源处理记忆
- **[策略引擎](./reference/policy-engine.md):** 细粒度执行控制
- **[工具参考](./reference/tools.md):** 工具定义、注册和使用信息

## 资源

支持、发布历史和法律信息。

- **[常见问题](./resources/faq.md):** 常见问题解答
- **[配额与定价](./resources/quota-and-pricing.md):** 限制和计费详情
- **[条款与隐私](./resources/tos-privacy.md):** 官方声明和条款
- **[故障排除](./resources/troubleshooting.md):** 常见问题和解决方案
- **[卸载](./resources/uninstall.md):** 如何卸载 Strli Agent

## 开发

- **[贡献指南](/docs/contributing):** 如何为 Strli Agent 做贡献
- **[集成测试](./integration-tests.md):** 运行集成测试
- **[Issue 和 PR 自动化](./issue-and-pr-automation.md):** Issue 和 PR 的自动化
- **[本地开发](./local-development.md):** 搭建本地开发环境
- **[NPM 包结构](./npm.md):** NPM 包的结构

## 版本发布

- **[发布说明](./changelogs/index.md):** 所有版本的发布说明
- **[稳定版](./changelogs/latest.md):** 最新稳定版本
- **[预览版](./changelogs/preview.md):** 最新预览版本