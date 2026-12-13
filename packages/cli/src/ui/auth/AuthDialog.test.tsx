/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithProviders } from '../../test-utils/render.js';
import { AuthDialog } from './AuthDialog.js';
import type { Config } from '@google/gemini-cli-core';
import type { LoadedSettings } from '../../config/settings.js';
import { Text } from 'ink';

vi.mock('./StrliModelConfigDialog.js', () => ({
  StrliModelConfigDialog: vi.fn(() => <Text>StrliModelConfigDialog</Text>),
}));

describe('AuthDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders StrliModelConfigDialog', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <AuthDialog
        config={{} as Config}
        settings={{} as LoadedSettings}
        setAuthState={vi.fn()}
        authError={null}
        onAuthError={vi.fn()}
        setAuthContext={vi.fn()}
      />,
    );
    expect(lastFrame()).toContain('StrliModelConfigDialog');
    unmount();
  });
});
