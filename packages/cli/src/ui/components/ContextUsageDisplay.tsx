/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Text } from 'ink';
import { isStrliDistribution } from '@google/gemini-cli-core';
import { theme } from '../semantic-colors.js';
import {
  formatStrliContextUsage,
  getContextUsagePercentage,
} from '../utils/contextUsage.js';
import { useSettings } from '../contexts/SettingsContext.js';
import {
  MIN_TERMINAL_WIDTH_FOR_FULL_LABEL,
  DEFAULT_COMPRESSION_THRESHOLD,
} from '../constants.js';

export const ContextUsageDisplay = ({
  promptTokenCount,
  model,
  terminalWidth,
  compact = false,
}: {
  promptTokenCount: number;
  model: string | undefined;
  terminalWidth: number;
  compact?: boolean;
}) => {
  const settings = useSettings();
  const isStrli = isStrliDistribution();
  const strliUsage = isStrli
    ? formatStrliContextUsage(promptTokenCount, model, compact)
    : undefined;
  const percentage = strliUsage
    ? strliUsage.percentage
    : getContextUsagePercentage(promptTokenCount, model);
  const percentageUsed = (percentage * 100).toFixed(0);

  const threshold =
    settings.merged.model?.compressionThreshold ??
    DEFAULT_COMPRESSION_THRESHOLD;

  let textColor = theme.text.secondary;
  if (percentage >= 1.0) {
    textColor = theme.status.error;
  } else if (percentage >= threshold) {
    textColor = theme.status.warning;
  }

  if (strliUsage) {
    return <Text color={textColor}>{strliUsage.text}</Text>;
  }

  const label =
    terminalWidth < MIN_TERMINAL_WIDTH_FOR_FULL_LABEL ? '%' : '% used';

  return (
    <Text color={textColor}>
      {percentageUsed}
      {label}
    </Text>
  );
};
