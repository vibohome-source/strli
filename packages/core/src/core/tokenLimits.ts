/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  loadStrliProviderConfig,
  STRLI_PROVIDER_DEFAULTS,
} from './strliProvider.js';

type Model = string;
type TokenCount = number;

export const DEFAULT_TOKEN_LIMIT = 1_048_576;
export const DEFAULT_OUTPUT_TOKEN_LIMIT = 65_536;
export const GEMMA_4_TOKEN_LIMIT = 256_000;

export function tokenLimit(_model: Model): TokenCount {
  try {
    return (
      loadStrliProviderConfig(false)?.contextWindow ??
      STRLI_PROVIDER_DEFAULTS.contextWindow
    );
  } catch {
    return STRLI_PROVIDER_DEFAULTS.contextWindow;
  }
}

export function outputTokenLimit(_model: Model): TokenCount | undefined {
  return undefined;
}
