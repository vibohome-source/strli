# Strli Agent 快速入门

欢迎使用 Strli Agent！本指南将帮助你安装、配置并开始使用 Strli Agent，直接在终端中提升你的工作效率。

## 快速开始：安装、认证、配置、使用

Strli Agent 将强大的大语言模型能力直接带入你的命令行界面。作为 AI 编程助手，Strli Agent 可以帮助你完成各种任务，从理解和生成代码到审查和编辑文档。

## 安装

标准安装方法使用 `npm`：

```bash
npm install -g @strli/strli-agent
```

安装完成后，从命令行运行 Strli Agent：

```bash
strli
```

更多安装选项请参考 [Strli Agent 安装指南](./installation.md)。

## 认证

开始使用 Strli Agent 前，你需要进行认证。大多数情况下，你可以使用现有的账号登录：

1. 安装后运行 Strli Agent：

   ```bash
   strli
   ```

2. 当提示 "How would you like to authenticate for this project?" 时，选择 **1. Sign in with Strli**。

3. 选择你的账号。

4. 点击 **Sign in**。

某些账号类型可能需要配置云项目。更多信息（包括其他认证方法）请参考 [Strli Agent 认证设置](./authentication.md)。

## 配置

Strli Agent 提供多种配置方式，包括环境变量、命令行参数和设置文件。

探索配置选项请参考 [Strli Agent 配置参考](../reference/configuration.md)。

## 使用

安装并认证后，你可以在终端中直接发出命令和提示词开始使用 Strli Agent。让它生成代码、解释文件等。

> [!NOTE]
> 这些示例演示潜在能力。实际结果可能因所用模型和项目环境而异。

### 基于内容重命名照片

你可以使用 Strli Agent 自动化需要视觉分析的文件管理任务。本例中，Strli Agent 根据照片实际内容重命名文件。

场景：你有一个包含以下文件的文件夹：

```bash
photos/photo1.png
photos/photo2.png
photos/photo3.png
```

给 Strli Agent 以下提示词：

```cli
Rename the photos in my "photos" directory based on their contents.
```

结果：Strli Agent 会请求重命名文件的权限。

选择 **Allow once**，文件将被重命名：

```bash
photos/yellow_flowers.png
photos/antique_dresser.png
photos/green_android_robot.png
```

### 通过阅读代码解释仓库

Strli Agent 擅长快速探索代码库。以下示例展示如何让 Strli Agent 获取、分析并总结一个远程项目。

场景：你想通过检查源代码（而不仅是 README）来理解一个流行的开源工具。

给 Strli Agent 以下提示词：

```cli
Clone the 'chalk' repository from https://github.com/chalk/chalk, read its key source files, and explain how it works.
```

结果：Strli Agent 执行一系列操作来回答你的请求。

1. 首先，它请求运行 `git clone` 下载仓库的权限。
2. 接着，它找到重要源文件并请求读取权限。
3. 最后，分析代码后提供总结。

Strli Agent 基于实际源代码返回解释：

```markdown
The `chalk` library is a popular npm package for styling terminal output with
colors. After analyzing the source code, here's how it works:

- **Core functionality:** The main file sets up a chainable API. Each color or
  modifier (like `bold` or `italic`) is a getter that appends the corresponding
  ANSI escape code to an internal stack.

- **Chainable API:** When you call `chalk.red.bold('Hello')`, you are accessing
  getters. The `red` getter adds the red color code, and the `bold` getter adds
  the bold code.

- **Output generation:** When the chain is treated as a string (for example, in
  `console.log`), a final `toString()` method is called. This method joins all
  the stored ANSI codes, wraps them around the input string ('Hello'), and adds
  a reset code at the end. This produces the final, styled string that the
  terminal can render.
```

### 合并两个电子表格

Strli Agent 可以处理和转换跨多个文件的数据。用此能力合并报告或重新格式化数据集，无需手动复制。

场景：你有两个 .csv 文件：`Revenue - 2023.csv` 和 `Revenue - 2024.csv`。每个文件包含月度收入数据。

给 Strli Agent 以下提示词：

```cli
Combine the two .csv files into a single .csv file, with each year a different column.
```

结果：Strli Agent 读取每个文件并请求写入新文件的权限。授权后提供合并数据：

```csv
Month,2023,2024
January,0,1000
February,0,1200
March,0,2400
April,900,500
May,1000,800
June,1000,900
July,1200,1000
August,1800,400
September,2000,2000
October,2400,3400
November,3400,1800
December,2100,9000
```

### 运行单元测试

Strli Agent 可以基于你的现有实现生成样板代码和测试。本例演示如何为 JavaScript 组件请求代码覆盖。

场景：你写了一个简单的登录页。想编写单元测试确保代码覆盖率。

给 Strli Agent 以下提示词：

```cli
Write unit tests for Login.js.
```

结果：Strli Agent 请求写入新文件权限并为你的登录页创建测试。

## 查看使用量和配额

使用 `/stats model` 命令查看当前 token 使用量和配额信息。该命令提供当前会话的 token 使用快照，以及支持模型的总体配额和使用情况。

更多关于 `/stats` 命令及其子命令的信息，请参考 [命令参考](../reference/commands.md#stats)。

## 后续步骤

- 参考 [文件管理](../cli/tutorials/file-management.md) 指南开始操作代码库
- 参考 [Shell 命令](../cli/tutorials/shell-commands.md) 了解终端集成