/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { renderHook } from '../../test-utils/render.js';
import { useAuthCommand, validateAuthMethodWithSettings } from './useAuth.js';
import { AuthType, type Config } from '@google/gemini-cli-core';
import { AuthState } from '../types.js';
import type { LoadedSettings } from '../../config/settings.js';

const mockValidateAuthMethod = vi.fn();

vi.mock('../../config/auth.js', () => ({
  validateAuthMethod: (authType: AuthType) => mockValidateAuthMethod(authType),
}));

describe('useAuth', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('validateAuthMethodWithSettings', () => {
    it('should return null if useExternal is true', async () => {
      const settings = {
        merged: {
          security: {
            auth: {
              useExternal: true,
            },
          },
        },
      } as LoadedSettings;

      const error = await validateAuthMethodWithSettings(
        AuthType.STRLI_API,
        settings,
      );
      expect(error).toBeNull();
    });

    it('should delegate to validateAuthMethod', async () => {
      const settings = {
        merged: {
          security: {
            auth: {},
          },
        },
      } as LoadedSettings;

      mockValidateAuthMethod.mockResolvedValue('Validation Error');
      const error = await validateAuthMethodWithSettings(
        AuthType.STRLI_API,
        settings,
      );
      expect(error).toBe('Validation Error');
      expect(mockValidateAuthMethod).toHaveBeenCalledWith(AuthType.STRLI_API);
    });
  });

  describe('useAuthCommand', () => {
    it('authenticates with STRLI_API when validation succeeds', async () => {
      mockValidateAuthMethod.mockResolvedValue(null);
      const mockConfig = {
        refreshAuth: vi.fn().mockResolvedValue(undefined),
      } as unknown as Config;
      const settings = {
        merged: { security: { auth: {} } },
      } as LoadedSettings;

      const { result } = await renderHook(() =>
        useAuthCommand(settings, mockConfig),
      );

      await act(async () => {});

      expect(mockConfig.refreshAuth).toHaveBeenCalledWith(AuthType.STRLI_API);
      expect(result.current.authState).toBe(AuthState.Authenticated);
      expect(result.current.authError).toBeNull();
    });

    it('sets authError and Updating state if refreshAuth fails', async () => {
      mockValidateAuthMethod.mockResolvedValue(null);
      const mockConfig = {
        refreshAuth: vi.fn().mockRejectedValue(new Error('Auth Failed')),
      } as unknown as Config;
      const settings = {
        merged: { security: { auth: {} } },
      } as LoadedSettings;

      const { result } = await renderHook(() =>
        useAuthCommand(settings, mockConfig),
      );

      await act(async () => {});

      expect(result.current.authError).toContain('Failed to initialize provider');
      expect(result.current.authState).toBe(AuthState.Updating);
    });
  });
});
