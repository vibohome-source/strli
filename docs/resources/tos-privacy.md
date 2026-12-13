# Strli Agent: License, Terms, and Privacy Notices

Strli Agent is an open-source terminal AI coding assistant licensed under the
Apache License, Version 2.0 (see `LICENSE` and `strli/NOTICE`).

## Data flow and privacy

When you run Strli Agent, all file reads, shell commands, tool execution,
session checkpoints, and configuration files remain local to your machine unless
you send prompts or invoke network tools:

- **Configured Model Provider:** Prompts, conversation history, active file
  context, and tool outputs are sent exclusively to the OpenAI-compatible model
  endpoint you configure in `~/.config/strli/model.json` (or via environment
  variables). The terms of service and privacy policy of that model provider
  govern how it handles your requests.
- **Web Tools (`web_search` and `web_fetch`):** Search queries and fetched URLs
  are sent only when you approve or invoke those tools, using your locally
  configured search backend (`SearXNG`, `Google CSE`, `Serper`, etc.) or direct
  HTTP fetch with User-Agent `Strli-Agent/<version>`.
- **MCP Servers & Remote Agents:** Requests to user-configured MCP servers or
  remote agents are sent only to endpoints explicitly enabled in your local or
  workspace configuration.

## Telemetry and usage data

OpenTelemetry export is **disabled by default**. Strli Agent does not send
telemetry to any upstream cloud service unless you explicitly enable
OpenTelemetry (`telemetry.enabled` or `GEMINI_TELEMETRY_ENABLED=true`) and
configure a local file (`telemetry.outfile`) or your own OTLP collector endpoint
(`telemetry.otlpEndpoint`).

For configuration details, see
[Observability with OpenTelemetry](../cli/telemetry.md).
