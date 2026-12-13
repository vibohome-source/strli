/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { AuthType, loadStrliProviderConfig } from '@google/gemini-cli-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateAuthMethod } from './auth.js';

vi.mock('@google/gemini-cli-core', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@google/gemini-cli-core')>();
  return {
    ...actual,
    loadStrliProviderConfig: vi.fn(),
  };
});

vi.mock('./settings.js', () => ({
  loadEnvironment: vi.fn(),
  loadSettings: vi.fn().mockReturnValue({
    merged: vi.fn().mockReturnValue({}),
  }),
}));

describe('validateAuthMethod', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns null for STRLI_API when provider config loads', async () => {
    vi.mocked(loadStrliProviderConfig).mockReturnValue({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'local-model',
      contextWindow: 32768,
      timeoutSeconds: 60,
      apiKey: 'test-key',
    });
    await expect(validateAuthMethod(AuthType.STRLI_API)).resolves.toBeNull();
  });

  it('returns error message for STRLI_API when provider config throws', async () => {
    vi.mocked(loadStrliProviderConfig).mockImplementation(() => {
      throw new Error('Missing provider config');
    });
    await expect(validateAuthMethod(AuthType.STRLI_API)).resolves.toBe(
      'Missing provider config',
    );
  });

  it('rejects removed legacy Google auth methods', async () => {
    await expect(validateAuthMethod('oauth-personal')).resolves.toBe(
      'Google 登录已移除，请配置模型服务。',
    );
    await expect(validateAuthMethod('gemini-api-key')).resolves.toBe(
      'Google 登录已移除，请配置模型服务。',
    );
  });
});
