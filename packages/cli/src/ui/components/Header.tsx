/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { Box, Text } from 'ink';
import Gradient from 'ink-gradient';
import { isStrliDistribution } from '@google/gemini-cli-core';
import { ThemedGradient } from './ThemedGradient.js';
import { theme } from '../semantic-colors.js';
import {
  shortAsciiLogo,
  longAsciiLogo,
  tinyAsciiLogo,
  strliShortAsciiLogo,
  strliLongAsciiLogo,
  strliTinyAsciiLogo,
} from './AsciiArt.js';
import { getAsciiArtWidth } from '../utils/textUtils.js';
import { useTerminalSize } from '../hooks/useTerminalSize.js';
import { useSnowfall } from '../hooks/useSnowfall.js';
import { STRLI_GRADIENT_COLORS } from '../utils/strliBranding.js';

interface HeaderProps {
  customAsciiArt?: string; // For user-defined ASCII art
  version: string;
  nightly: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  customAsciiArt,
  version,
  nightly,
}) => {
  const { columns: terminalWidth } = useTerminalSize();
  const isStrli = isStrliDistribution();
  const longLogo = isStrli ? strliLongAsciiLogo : longAsciiLogo;
  const shortLogo = isStrli ? strliShortAsciiLogo : shortAsciiLogo;
  const tinyLogo = isStrli ? strliTinyAsciiLogo : tinyAsciiLogo;

  let displayTitle;
  const widthOfLongLogo = getAsciiArtWidth(longLogo);
  const widthOfShortLogo = getAsciiArtWidth(shortLogo);

  if (customAsciiArt) {
    displayTitle = customAsciiArt;
  } else if (terminalWidth >= widthOfLongLogo) {
    displayTitle = longLogo;
  } else if (terminalWidth >= widthOfShortLogo) {
    displayTitle = shortLogo;
  } else {
    displayTitle = tinyLogo;
  }

  const artWidth = getAsciiArtWidth(displayTitle);
  const title = useSnowfall(displayTitle);
  const useStrliGradient = isStrli && theme.ui.gradient?.length !== 0;

  return (
    <Box
      alignItems="flex-start"
      width={artWidth}
      flexShrink={0}
      flexDirection="column"
    >
      {useStrliGradient ? (
        <Gradient colors={[...STRLI_GRADIENT_COLORS]}>
          <Text>{title}</Text>
        </Gradient>
      ) : (
        <ThemedGradient>{title}</ThemedGradient>
      )}
      {nightly && (
        <Box width="100%" flexDirection="row" justifyContent="flex-end">
          {useStrliGradient ? (
            <Gradient colors={[...STRLI_GRADIENT_COLORS]}>
              <Text>v{version}</Text>
            </Gradient>
          ) : (
            <ThemedGradient>v{version}</ThemedGradient>
          )}
        </Box>
      )}
    </Box>
  );
};
