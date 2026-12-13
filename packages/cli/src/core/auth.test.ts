/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { performInitialAuth } from './auth.js';
import { type Config, AuthType } from '@google/gemini-cli-core';

describe('auth', () => {
  let mockConfig: Config;

  beforeEach(() => {
    mockConfig = {
      refreshAuth: vi.fn(),
    } as unknown as Config;
  });

  it('should return null if authType is undefined', async () => {
    const result = await performInitialAuth(mockConfig, undefined);
    expect(result).toEqual({ authError: null });
    expect(mockConfig.refreshAuth).not.toHaveBeenCalled();
  });

  it('should return null on successful auth', async () => {
    const result = await performInitialAuth(mockConfig, AuthType.STRLI_API);
    expect(result).toEqual({ authError: null });
    expect(mockConfig.refreshAuth).toHaveBeenCalledWith(AuthType.STRLI_API);
  });

  it('should return error message on failed auth', async () => {
    const error = new Error('Authentication failed');
    vi.mocked(mockConfig.refreshAuth).mockRejectedValue(error);
    const result = await performInitialAuth(mockConfig, AuthType.STRLI_API);
    expect(result).toEqual({
      authError: 'Failed to initialize provider. Message: Authentication failed',
    });
    expect(mockConfig.refreshAuth).toHaveBeenCalledWith(AuthType.STRLI_API);
  });
});
