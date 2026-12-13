/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../semantic-colors.js';
import type { Config } from '@google/gemini-cli-core';

interface UserIdentityProps {
  config: Config;
}

export const UserIdentity: React.FC<UserIdentityProps> = ({ config }) => {
  const authType = config.getContentGeneratorConfig()?.authType;

  if (!authType) {
    return null;
  }

  return (
    <Box flexDirection="column">
      <Box>
        <Text color={theme.text.primary} wrap="truncate-end">
          模型服务已配置
        </Text>
        <Text color={theme.text.secondary}> /provider</Text>
      </Box>
    </Box>
  );
};
