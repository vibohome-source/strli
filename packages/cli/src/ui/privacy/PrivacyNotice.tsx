/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Box, Newline, Text } from 'ink';
import type { Config } from '@google/gemini-cli-core';
import { theme } from '../semantic-colors.js';
import { useKeypress } from '../hooks/useKeypress.js';

interface PrivacyNoticeProps {
  onExit: () => void;
  config?: Config;
}

export const PrivacyNotice = ({ onExit }: PrivacyNoticeProps) => {
  useKeypress(
    (key) => {
      if (key.name === 'escape') {
        onExit();
        return true;
      }
      return false;
    },
    { isActive: true },
  );

  return (
    <Box borderStyle="round" padding={1} flexDirection="column">
      <Box flexDirection="column" marginBottom={1}>
        <Text bold color={theme.text.accent}>
          Strli Agent Privacy &amp; Data Notice
        </Text>
        <Newline />
        <Text color={theme.text.primary}>
          • Strli Agent stores settings, session state, and extensions locally
          under ~/.strli and model endpoint configuration under
          ~/.config/strli/model.json.
        </Text>
        <Text color={theme.text.primary}>
          • Prompts, files, and tool outputs are sent only to the OpenAI-compatible
          model endpoint you configured (plus any MCP servers or web tools you
          explicitly invoke).
        </Text>
        <Text color={theme.text.primary}>
          • Telemetry and usage statistics are disabled unless explicitly enabled
          in your local telemetry settings.
        </Text>
        <Newline />
        <Text color={theme.text.secondary}>Press Esc to exit.</Text>
      </Box>
    </Box>
  );
};
