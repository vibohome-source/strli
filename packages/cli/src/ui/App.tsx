/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { useIsScreenReaderEnabled } from 'ink';
import { useUIState } from './contexts/UIStateContext.js';
import { StreamingContext } from './contexts/StreamingContext.js';
import { QuittingDisplay } from './components/QuittingDisplay.js';
import { ScreenReaderAppLayout } from './layouts/ScreenReaderAppLayout.js';
import { DefaultAppLayout } from './layouts/DefaultAppLayout.js';
import { AlternateBufferQuittingDisplay } from './components/AlternateBufferQuittingDisplay.js';
import { useAlternateBuffer } from './hooks/useAlternateBuffer.js';
import { useScrollActions } from './contexts/ScrollProvider.js';
import { useKeypress } from './hooks/useKeypress.js';
import { useKeyMatchers } from './hooks/useKeyMatchers.js';
import { Command } from './key/keyMatchers.js';

export const App = () => {
  const uiState = useUIState();
  const isAlternateBuffer = useAlternateBuffer();
  const isScreenReaderEnabled = useIsScreenReaderEnabled();
  const keyMatchers = useKeyMatchers();
  const { scrollLatestNested } = useScrollActions();

  useKeypress(
    (key) => {
      if (keyMatchers[Command.SCROLL_OUTPUT_UP](key)) {
        return scrollLatestNested('up');
      }
      if (keyMatchers[Command.SCROLL_OUTPUT_DOWN](key)) {
        return scrollLatestNested('down');
      }
      return false;
    },
    {
      isActive:
        !uiState.dialogsVisible &&
        !uiState.embeddedShellFocused &&
        !uiState.quittingMessages,
      priority: true,
    },
  );

  if (uiState.quittingMessages) {
    if (isAlternateBuffer) {
      return (
        <StreamingContext.Provider value={uiState.streamingState}>
          <AlternateBufferQuittingDisplay />
        </StreamingContext.Provider>
      );
    } else {
      return <QuittingDisplay />;
    }
  }

  return (
    <StreamingContext.Provider value={uiState.streamingState}>
      {isScreenReaderEnabled ? <ScreenReaderAppLayout /> : <DefaultAppLayout />}
    </StreamingContext.Provider>
  );
};
