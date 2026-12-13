/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Text } from 'ink';
import { theme } from '../semantic-colors.js';
import { formatStrliContextUsage } from '../utils/contextUsage.js';
import { useSettings } from '../contexts/SettingsContext.js';
import { DEFAULT_COMPRESSION_THRESHOLD } from '../constants.js';

export const ContextUsageDisplay = ({
  promptTokenCount,
  model,
  terminalWidth: _terminalWidth,
  compact = false,
}: {
  promptTokenCount: number;
  model: string | undefined;
  terminalWidth: number;
  compact?: boolean;
}) => {
  const settings = useSettings();
  const strliUsage = formatStrliContextUsage(promptTokenCount, model, compact);
  const percentage = strliUsage.percentage;

  const threshold =
    settings.merged.model?.compressionThreshold ??
    DEFAULT_COMPRESSION_THRESHOLD;

  let textColor = theme.text.secondary;
  if (percentage >= 1.0) {
    textColor = theme.status.error;
  } else if (percentage >= threshold) {
    textColor = theme.status.warning;
  }

  return <Text color={textColor}>{strliUsage.text}</Text>;
};
