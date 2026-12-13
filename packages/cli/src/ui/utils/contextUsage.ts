/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { tokenLimit } from '@google/gemini-cli-core';

export function getContextUsagePercentage(
  promptTokenCount: number,
  model: string | undefined,
): number {
  if (!model || typeof model !== 'string' || model.length === 0) {
    return 0;
  }
  const limit = tokenLimit(model);
  if (limit <= 0) {
    return 0;
  }
  return promptTokenCount / limit;
}

export function isContextUsageHigh(
  promptTokenCount: number,
  model: string | undefined,
  threshold = 0.6,
): boolean {
  return getContextUsagePercentage(promptTokenCount, model) > threshold;
}

/**
 * Formats a token count concisely for footer display (e.g. `850`, `27.8k`, `131k`, `1.05M`).
 */
export function formatCompactTokens(count: number): string {
  const n = Number.isFinite(count) && count > 0 ? Math.round(count) : 0;
  if (n < 1000) {
    return String(n);
  }
  if (n < 99_950) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  if (n < 999_500) {
    return `${Math.round(n / 1000)}k`;
  }
  return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
}

/**
 * Formats context window usage for Strli distribution as `used/limit (pct%)`.
 */
export function formatStrliContextUsage(
  promptTokenCount: number,
  model: string | undefined,
  compact = false,
): { text: string; percentage: number; limit: number } {
  const limit =
    model && typeof model === 'string' && model.length > 0
      ? tokenLimit(model)
      : 0;
  const percentage = limit > 0 ? promptTokenCount / limit : 0;
  const pct = Math.round(percentage * 100);
  if (limit <= 0 || compact) {
    return { text: `${pct}%`, percentage, limit };
  }
  return {
    text: `${formatCompactTokens(promptTokenCount)}/${formatCompactTokens(limit)} (${pct}%)`,
    percentage,
    limit,
  };
}
