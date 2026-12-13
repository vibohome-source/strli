/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** Default surface value when no environment is detected. */
export const SURFACE_NOT_SET = 'terminal';

/**
 * Determines the surface/distribution channel the CLI is running in.
 *
 * Priority:
 * 1. `STRLI_SURFACE` / `GEMINI_CLI_SURFACE` env var
 * 2. `SURFACE` env var (legacy override)
 * 3. GitHub Actions (`GITHUB_SHA`)
 * 4. Fallback `'terminal'`
 */
export function determineSurface(): string {
  const customSurface =
    process.env['STRLI_SURFACE'] ||
    process.env['GEMINI_CLI_SURFACE'] ||
    process.env['SURFACE'];
  if (customSurface) {
    return customSurface;
  }

  if (process.env['TERM_PROGRAM'] === 'vscode' || process.env['VSCODE_PID']) {
    return 'vscode';
  }

  if (process.env['GITHUB_SHA']) {
    return 'GitHub';
  }

  return SURFACE_NOT_SET;
}
