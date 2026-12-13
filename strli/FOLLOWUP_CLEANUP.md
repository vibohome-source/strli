# Strli Agent Follow-Up Cleanup Inventory

This document records legacy Gemini / Google compatibility paths and identifiers
intentionally retained during the `cleanup/strli-only` pass so future
breaking-change releases can deprecate or rename them deliberately.

## 1. Temporarily Retained Extension Compatibility Paths

Third-party Gemini CLI extensions currently distribute manifests named
`gemini-extension.json` and default context files named `GEMINI.md`. These
fallbacks remain active for backward compatibility:

- `packages/core/src/config/storage.ts#L544-L553`:
  - `Storage.getExtensionsConfigPath()` prefers `strli-extension.json`, with a
    `TODO(strli-followup)` fallback to `gemini-extension.json` when present.
- `packages/cli/src/config/extensions/variables.ts#L25-L26`:
  - `EXTENSIONS_CONFIG_FILENAME = 'gemini-extension.json'`
  - `INSTALL_METADATA_FILENAME = '.gemini-extension-install.json'`
- `packages/cli/src/config/extensions/extensionContentSummary.ts#L197`:
  - `MANIFEST_FILE = 'gemini-extension.json'` (plus summary/hash JSDoc and
    parsing helpers referencing it).
- `packages/cli/src/commands/extensions/validate.ts#L76` &
  `packages/cli/src/commands/extensions/new.ts#L66`:
  - Validation error messaging and extension scaffolding still read/create
    `gemini-extension.json`.
- `packages/cli/src/commands/extensions/examples/{policies,themes-example,mcp-server}/README.md`:
  - Example extension documentation still references `gemini-extension.json`.
- `packages/cli/src/config/extension-manager.ts#L1427-L1435`:
  - `getContextFileNames()` returns `['STRLI.md', 'GEMINI.md']` when
    `contextFileName` is omitted, marked with `TODO(strli-followup)` until
    extensions migrate to `STRLI.md`.
- `packages/core/src/config/constants.ts#L47` &
  `packages/core/src/config/extensions/integrity.ts#L18,L50`:
  - `KEYCHAIN_SERVICE_NAME = 'gemini-cli-extension-integrity'` (kept so existing
    macOS/Linux keychain entries remain readable).

## 2. Intentionally Retained Runtime & Legal Items

- **User data migration**: `migrateLegacyGeminiDirIfNeeded` in
  `packages/core/src/config/storage.ts#L51,L124` (one-time migration from
  `~/.gemini` to `~/.strli`).
- **Google Custom Search provider**: `GOOGLE_CSE_API_KEY` and `GOOGLE_CSE_CX`
  env vars in `packages/core/src/core/strliWebSearch.ts` (explicitly configured
  user search backend for `web_search`).
- **Type/content SDK**: `@google/genai` in `packages/core/package.json#L31`
  (shared schema/content types used across the conversation engine and
  `openAiContentGenerator.ts`).
- **Keychain service names**: `KEYCHAIN_SERVICE_NAME = 'gemini-cli-api-key'`
  (`packages/core/src/core/apiKeyCredentialStorage.ts#L12`) and
  `'gemini-cli-extension-integrity'`
  (`packages/core/src/config/constants.ts#L47`) for existing credential
  compatibility.
- **Test/smoke compatibility**: `FakeContentGenerator`
  (`--fake-responses-non-strict`) and tolerant handling of legacy `model.name`
  (e.g. `gemini-2.5-flash`) required by
  `/root/strliOS/scripts/test_source_agent.py`.
- **Legal attribution**: Apache-2.0 headers (`Copyright 20xx Google LLC`), root
  `LICENSE`, `strli/NOTICE`, `strli/upstream.json`, and
  `.github/secret_scanning.yml`.
- **Low-risk internal identifiers (P3)**: `@google/gemini-cli*` npm workspace
  names and internal TypeScript class/enum names (`GeminiClient`, `GeminiChat`,
  `GeminiEventType`, etc.) kept out of scope to preserve minimal diff churn.
