/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthType, type Config } from '@google/gemini-cli-core';
import { renderWithProviders } from '../../test-utils/render.js';
import { UserIdentity } from './UserIdentity.js';

describe('UserIdentity', () => {
  let mockConfig: Config;

  beforeEach(() => {
    vi.clearAllMocks();
    mockConfig = {
      getContentGeneratorConfig: vi.fn().mockReturnValue({
        authType: AuthType.STRLI_API,
      }),
    } as unknown as Config;
  });

  it('returns null when authType is undefined', async () => {
    vi.mocked(mockConfig.getContentGeneratorConfig).mockReturnValue({});
    const { lastFrame, unmount } = await renderWithProviders(
      <UserIdentity config={mockConfig} />,
    );
    expect(lastFrame()).toBe('');
    unmount();
  });

  it('renders Strli provider identity and /provider hint', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <UserIdentity config={mockConfig} />,
    );
    const output = lastFrame();
    expect(output).toContain('模型服务已配置');
    expect(output).toContain('/provider');
    unmount();
  });
});
