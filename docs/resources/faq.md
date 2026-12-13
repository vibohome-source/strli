# Frequently asked questions (FAQ)

This page answers common questions and solutions to frequent problems
encountered while using Strli Agent.

## General issues

### Why am I getting an `API error: 429` or provider connection error?

This error indicates that your configured model provider rate-limited or
rejected a request, or the endpoint is unreachable.

To resolve this, you can:

- **Check your provider configuration:** Run `strli models --help` or use
  `/auth` inside a session to verify the active endpoint URL, API key, and model
  ID in `~/.config/strli/model.json`.
- **Switch models:** Use `/model` to switch to another configured or local
  fallback model.
- **Adjust request size:** Start a fresh conversation (`/clear`) or compress
  long history (`/compress`) to reduce token usage per turn.

### Why am I getting an `ERR_REQUIRE_ESM` error when running `npm run start` from source?

This error typically occurs in Node.js projects when there is a mismatch between
CommonJS and ES Modules. Ensure that:

1.  Your `package.json` has `"type": "module"`.
2.  Your `tsconfig.json` has `"module": "NodeNext"` or a compatible setting in
    `compilerOptions`.

If the problem persists when developing from source, try running `npm ci` to
refresh `node_modules`.

### Where are my settings and sessions stored?

- Global settings and session data are stored under `~/.strli/` (legacy
  `~/.gemini/` directories from older releases are automatically migrated when
  first detected).
- Provider profiles and model endpoints are stored under
  `~/.config/strli/model.json`.
- Project-specific settings live in `<project>/.strli/settings.json`.

## Installation and updates

### How do I check which version of Strli Agent I'm currently running?

You can check your current Strli Agent version using one of these methods:

- Run `strli --version` or `strli -v` from your terminal
- Inside an active Strli Agent session, run `/about`

### How do I update Strli Agent?

- **Debian / strliOS package:** Update via
  `apt update && apt upgrade strli-agent-cli` (or your distribution package
  workflow).
- **Source checkout:** Pull changes, rebuild, and re-bundle via `make agent` in
  the strliOS workspace or `npm run build && npm run bundle` inside
  `strli-agent`.

## Platform-specific issues

### Why does a shell command fail when using Unix utilities on Windows?

Commands like `chmod` are specific to Unix-like operating systems (Linux,
macOS). On Windows, run Strli Agent inside WSL or use PowerShell/Windows
equivalents (`icacls`, etc.).

## Troubleshooting

For additional issues, see the [Troubleshooting guide](troubleshooting.md).
