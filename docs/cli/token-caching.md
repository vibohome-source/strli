# Token caching and cost optimization

Strli Agent tracks cached prompt token usage reported by OpenAI-compatible model
providers when the active endpoint returns cached-token accounting in usage
responses.

You can view your session token usage and cached token savings using the
`/stats` command. When cached tokens are reported by your provider, they are
displayed in the `/stats` output.
