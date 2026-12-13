# Web search tool (`web_search`)

The `web_search` tool allows Strli Agent to retrieve up-to-date information,
documentation, and facts from the internet using your configured web search
backend.

## Technical reference

The agent uses this tool when your request requires knowledge of current events,
live package versions, or online documentation not available in local workspace
files.

### Arguments

- `query` (string, required): The search query to be executed.

## Technical behavior

- **Supported backends:** Calls `executeStrliWebSearch`, supporting configurable
  search providers such as **SearXNG**, **Google Custom Search (CSE)**
  (`GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`), **Serper**, or other configured
  endpoints.
- **Results:** Returns ranked titles, URLs, and snippets directly to the model
  so it can synthesize answers and cite sources.
- **Legacy alias:** Existing `tools.exclude` / `tools.allowed` policies
  referencing `web_search` are automatically mapped to `web_search` for backward
  compatibility.

## Use cases

- Researching the latest version or API of a software library.
- Finding solutions to recent software bugs or security advisories.
- Discovering URLs to inspect further with [`web_fetch`](./web-fetch.md).

## Next steps

- Follow the [Web tools guide](../cli/tutorials/web-tools.md) for practical
  usage examples.
- Explore the [Web fetch tool reference](./web-fetch.md) for direct URL access.
