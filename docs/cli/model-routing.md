# Model routing and fallback

Strli Agent selects your active model from your configured provider profile
(`~/.config/strli/model.json`) and supports automatic fallback to a secondary
model when enabled in your provider configuration.

## How it works

1.  **Override precedence:** If you pass `--model <name>` or set `model.name`
    for the current session, Strli Agent uses that explicit model override.
2.  **Provider default model:** When no override is active, Strli Agent uses the
    default model configured in your active provider profile
    (`~/.config/strli/model.json`, editable via `strli models` or `/auth`).
3.  **Automatic availability fallback:** If the primary model is marked
    unavailable during a session and a fallback model is configured,
    `ModelAvailabilityService` routes requests according to your active
    availability policy.

## Model selection precedence

The model used by Strli Agent is determined by the following order of
precedence:

1.  **`--model` command-line flag:** A model specified with the `--model` flag
    when launching `strli`.
2.  **`STRLI_MODEL` environment variable:** Used if `--model` is not passed on
    the command line.
3.  **`model.name` in `settings.json`:** Session/user default override in
    `.strli/settings.json`.
4.  **Configured provider default:** The default model from
    `~/.config/strli/model.json`.
