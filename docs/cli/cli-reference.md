# Strli Agent cheatsheet

This page provides a reference for commonly used Strli Agent commands, options,
and parameters.

## CLI commands

| Command                            | Description                        | Example                                                      |
| ---------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `strli`                           | Start interactive REPL             | `strli`                                                     |
| `strli -p "query"`                | Query non-interactively            | `strli -p "summarize README.md"`                            |
| strli "query"                     | Query and continue interactively   | strli "explain this project"                                |
| `cat file \| strli`               | Process piped content              | `cat logs.txt \| strli`<br>`Get-Content logs.txt \| strli` |
| `strli -i "query"`                | Execute and continue interactively | `strli -i "What is the purpose of this project?"`           |
| `strli -r "latest"`               | Continue most recent session       | `strli -r "latest"`                                         |
| `strli -r "latest" "query"`       | Continue session with a new prompt | `strli -r "latest" "Check for type errors"`                 |
| `strli -r "<session-id>" "query"` | Resume session by ID               | `strli -r "abc123" "Finish this PR"`                        |
| `strli update`                    | Update to latest version           | `strli update`                                              |
| `strli extensions`                | Manage extensions                  | See [Extensions Management](#extensions-management)          |
| `strli mcp`                       | Configure MCP servers              | See [MCP Server Management](#mcp-server-management)          |

### Positional arguments

| Argument | Type              | Description                                                                                                |
| -------- | ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `query`  | string (variadic) | Positional prompt. Defaults to interactive mode in a TTY. Use `-p/--prompt` for non-interactive execution. |

## Interactive commands

These commands are available within the interactive REPL.

| Command              | Description                                     |
| -------------------- | ----------------------------------------------- |
| `/skills reload`     | Reload discovered skills from disk              |
| `/agents reload`     | Reload the agent registry                       |
| `/commands list`     | List available custom slash commands            |
| `/commands reload`   | Reload custom slash commands                    |
| `/memory reload`     | Reload context files (for example, `STRLI.md`) |
| `/mcp reload`        | Restart and reload MCP servers                  |
| `/extensions reload` | Reload all active extensions                    |
| `/help`              | Show help for all commands                      |
| `/quit`              | Exit the interactive session                    |

## CLI Options

| Option                           | Alias | Type    | Default   | Description                                                                                                                                                            |
| -------------------------------- | ----- | ------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--debug`                        | `-d`  | boolean | `false`   | Run in debug mode with verbose logging                                                                                                                                 |
| `--version`                      | `-v`  | -       | -         | Show CLI version number and exit                                                                                                                                       |
| `--help`                         | `-h`  | -       | -         | Show help information                                                                                                                                                  |
| `--model`                        | `-m`  | string  | `auto`    | Model to use. See [Model Selection](#model-selection) for available values.                                                                                            |
| `--prompt`                       | `-p`  | string  | -         | Prompt text. Appended to stdin input if provided. Forces non-interactive mode.                                                                                         |
| `--prompt-interactive`           | `-i`  | string  | -         | Execute prompt and continue in interactive mode                                                                                                                        |
| `--worktree`                     | `-w`  | string  | -         | Start Gemini in a new git worktree. If no name is provided, one is generated automatically. Requires `experimental.worktrees: true` in settings.                       |
| `--sandbox`                      | `-s`  | boolean | `false`   | Run in a sandboxed environment for safer execution                                                                                                                     |
| `--skip-trust`                   | -     | boolean | `false`   | Trust the current workspace for this session, skipping the folder trust check.                                                                                         |
| `--approval-mode`                | -     | string  | `default` | Approval mode for tool execution. Choices: `default`, `auto_edit`, `yolo`, `plan`                                                                                      |
| `--yolo`                         | `-y`  | boolean | `false`   | **Deprecated.** Auto-approve all actions. Use `--approval-mode=yolo` instead.                                                                                          |
| `--experimental-acp`             | -     | boolean | -         | Start in ACP (Agent Code Pilot) mode. **Experimental feature.**                                                                                                        |
| `--experimental-zed-integration` | -     | boolean | -         | Run in Zed editor integration mode. **Experimental feature.**                                                                                                          |
| `--allowed-mcp-server-names`     | -     | array   | -         | Allowed MCP server names (comma-separated or multiple flags)                                                                                                           |
| `--allowed-tools`                | -     | array   | -         | **Deprecated.** Use the [Policy Engine](../reference/policy-engine.md) instead. Tools that are allowed to run without confirmation (comma-separated or multiple flags) |
| `--extensions`                   | `-e`  | array   | -         | List of extensions to use. If not provided, all extensions are enabled (comma-separated or multiple flags)                                                             |
| `--list-extensions`              | `-l`  | boolean | -         | List all available extensions and exit                                                                                                                                 |
| `--resume`                       | `-r`  | string  | -         | Resume a previous session. Use `"latest"` for most recent or index number (for example `--resume 5`)                                                                   |
| `--list-sessions`                | -     | boolean | -         | List available sessions for the current project and exit                                                                                                               |
| `--delete-session`               | -     | string  | -         | Delete a session by index number (use `--list-sessions` to see available sessions)                                                                                     |
| `--include-directories`          | -     | array   | -         | Additional directories to include in the workspace (comma-separated or multiple flags)                                                                                 |
| `--screen-reader`                | -     | boolean | -         | Enable screen reader mode for accessibility                                                                                                                            |
| `--output-format`                | `-o`  | string  | `text`    | The format of the CLI output. Choices: `text`, `json`, `stream-json`                                                                                                   |

## Model selection

The `--model` (or `-m`) flag lets you specify which Gemini model to use. You can
use either model aliases (user-friendly names) or concrete model names.

### Model aliases

These are convenient shortcuts that map to specific models:

| Alias        | Resolves To                                | Description                                                                                                               |
| ------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `auto`       | `strli-2.5-pro` or `strli-3-pro-preview` | **Default.** Resolves to the preview model if preview features are enabled, otherwise resolves to the standard pro model. |
| `pro`        | `strli-2.5-pro` or `strli-3-pro-preview` | For complex reasoning tasks. Uses preview model if enabled.                                                               |
| `flash`      | `strli-2.5-flash`                         | Fast, balanced model for most tasks.                                                                                      |
| `flash-lite` | `strli-2.5-flash-lite`                    | Fastest model for simple tasks.                                                                                           |

## Extensions management

| Command                                            | Description                                  | Example                                                                        |
| -------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------ |
| `strli extensions install <source>`               | Install extension from Git URL or local path | `strli extensions install https://github.com/user/my-extension`               |
| `strli extensions install <source> --ref <ref>`   | Install from specific branch/tag/commit      | `strli extensions install https://github.com/user/my-extension --ref develop` |
| `strli extensions install <source> --auto-update` | Install with auto-update enabled             | `strli extensions install https://github.com/user/my-extension --auto-update` |
| `strli extensions uninstall <name>`               | Uninstall one or more extensions             | `strli extensions uninstall my-extension`                                     |
| `strli extensions list`                           | List all installed extensions                | `strli extensions list`                                                       |
| `strli extensions update <name>`                  | Update a specific extension                  | `strli extensions update my-extension`                                        |
| `strli extensions update --all`                   | Update all extensions                        | `strli extensions update --all`                                               |
| `strli extensions enable <name>`                  | Enable an extension                          | `strli extensions enable my-extension`                                        |
| `strli extensions disable <name>`                 | Disable an extension                         | `strli extensions disable my-extension`                                       |
| `strli extensions link <path>`                    | Link local extension for development         | `strli extensions link /path/to/extension`                                    |
| `strli extensions new <path>`                     | Create new extension from template           | `strli extensions new ./my-extension`                                         |
| `strli extensions validate <path>`                | Validate extension structure                 | `strli extensions validate ./my-extension`                                    |

See [Extensions Documentation](../extensions/index.md) for more details.

## MCP server management

| Command                                                       | Description                     | Example                                                                                              |
| ------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `strli mcp add <name> <command>`                             | Add stdio-based MCP server      | `strli mcp add github npx -y @modelcontextprotocol/server-github`                                   |
| `strli mcp add <name> <url> --transport http`                | Add HTTP-based MCP server       | `strli mcp add api-server http://localhost:3000 --transport http`                                   |
| `strli mcp add <name> <command> --env KEY=value`             | Add with environment variables  | `strli mcp add slack node server.js --env SLACK_TOKEN=xoxb-xxx`                                     |
| `strli mcp add <name> <command> --scope user`                | Add with user scope             | `strli mcp add db node db-server.js --scope user`                                                   |
| `strli mcp add <name> <command> --include-tools tool1,tool2` | Add with specific tools         | `strli mcp add github npx -y @modelcontextprotocol/server-github --include-tools list_repos,get_pr` |
| `strli mcp remove <name>`                                    | Remove an MCP server            | `strli mcp remove github`                                                                           |
| `strli mcp list`                                             | List all configured MCP servers | `strli mcp list`                                                                                    |

See [MCP Server Integration](../tools/mcp-server.md) for more details.

## Skills management

| Command                          | Description                           | Example                                           |
| -------------------------------- | ------------------------------------- | ------------------------------------------------- |
| `strli skills list`             | List all discovered agent skills      | `strli skills list`                              |
| `strli skills install <source>` | Install skill from Git, path, or file | `strli skills install https://github.com/u/repo` |
| `strli skills link <path>`      | Link local agent skills via symlink   | `strli skills link /path/to/my-skills`           |
| `strli skills uninstall <name>` | Uninstall an agent skill              | `strli skills uninstall my-skill`                |
| `strli skills enable <name>`    | Enable an agent skill                 | `strli skills enable my-skill`                   |
| `strli skills disable <name>`   | Disable an agent skill                | `strli skills disable my-skill`                  |
| `strli skills enable --all`     | Enable all skills                     | `strli skills enable --all`                      |
| `strli skills disable --all`    | Disable all skills                    | `strli skills disable --all`                     |

See [Agent Skills Documentation](./skills.md) for more details.
