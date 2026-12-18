/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadedSettings } from '../../config/settings.js';
import { checkStrliUpdate } from '../../services/strliUpdater.js';
import { checkForUpdates, FETCH_TIMEOUT_MS } from './updateCheck.js';

vi.mock('../../services/strliUpdater.js', () => ({
  checkStrliUpdate: vi.fn(),
}));

const mockCheckStrliUpdate = vi.mocked(checkStrliUpdate);

describe('checkForUpdates', () => {
  let mockSettings: LoadedSettings;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env['DEV'];
    vi.stubEnv('STRLI_DISABLE_UPDATE_CHECK', '');

    mockSettings = {
      merged: {
        general: {
          enableAutoUpdateNotification: true,
        },
      },
    } as LoadedSettings;
  });

  afterEach(() => {
    delete process.env['DEV'];
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns null when enableAutoUpdateNotification is false', async () => {
    mockSettings.merged.general.enableAutoUpdateNotification = false;
    const result = await checkForUpdates(mockSettings);
    expect(result).toBeNull();
    expect(mockCheckStrliUpdate).not.toHaveBeenCalled();
  });

  it('returns null when STRLI_DISABLE_UPDATE_CHECK=1', async () => {
    vi.stubEnv('STRLI_DISABLE_UPDATE_CHECK', '1');
    expect(await checkForUpdates(mockSettings)).toBeNull();
    expect(mockCheckStrliUpdate).not.toHaveBeenCalled();
  });

  it('returns null when DEV=true', async () => {
    process.env['DEV'] = 'true';
    expect(await checkForUpdates(mockSettings)).toBeNull();
    expect(mockCheckStrliUpdate).not.toHaveBeenCalled();
  });

  it('returns null when no newer version is published', async () => {
    mockCheckStrliUpdate.mockResolvedValue({
      currentVersion: '0.6.0',
      latestVersion: '0.6.0',
      latestDisplayVersion: '0.6.0~strli1',
      hasUpdate: false,
      source: 'strlios',
      baseUrl: 'https://zx.strli.com',
      artifact: null,
      installContext: {
        mode: 'tarball-writable',
        installRoot: '/home/user/.local/lib/strli-agent',
      },
    });

    const result = await checkForUpdates(mockSettings);
    expect(result).toBeNull();
    expect(mockCheckStrliUpdate).toHaveBeenCalledWith({
      timeoutMs: FETCH_TIMEOUT_MS,
    });
  });

  it('returns UpdateObject with /update hint for writable installs', async () => {
    mockCheckStrliUpdate.mockResolvedValue({
      currentVersion: '0.6.0',
      latestVersion: '0.6.1',
      latestDisplayVersion: '0.6.1~strli1',
      hasUpdate: true,
      source: 'strlios',
      baseUrl: 'https://zx.strli.com',
      artifact: {
        filename: 'strli-agent_0.6.1~strli1_amd64.tar.gz',
        version: '0.6.1~strli1',
        sha256: 'a'.repeat(64),
        downloadUrl:
          'https://zx.strli.com/static/packages/strli-agent_0.6.1~strli1_amd64.tar.gz',
      },
      installContext: {
        mode: 'tarball-writable',
        installRoot: '/home/user/.local/lib/strli-agent',
      },
    });

    const result = await checkForUpdates(mockSettings);
    expect(result).toEqual({
      message: expect.stringContaining('0.6.0 → 0.6.1~strli1'),
      update: {
        current: '0.6.0',
        latest: '0.6.1',
        name: 'strli-agent',
      },
      isUpdating: false,
    });
    expect(result?.message).toContain('/update');
  });

  it('includes manual command hint for readonly installs', async () => {
    mockCheckStrliUpdate.mockResolvedValue({
      currentVersion: '0.6.0',
      latestVersion: '0.6.1',
      latestDisplayVersion: '0.6.1~strli1',
      hasUpdate: true,
      source: 'strlios',
      baseUrl: 'https://zx.strli.com',
      artifact: null,
      installContext: {
        mode: 'tarball-readonly',
        installRoot: '/usr/local/lib/strli-agent',
      },
      manualCommand: 'sudo strli update',
    });

    const result = await checkForUpdates(mockSettings);
    expect(result?.message).toContain('sudo strli update');
  });

  it('swallows network/check errors and returns null', async () => {
    mockCheckStrliUpdate.mockRejectedValue(new Error('Network timeout'));
    const result = await checkForUpdates(mockSettings);
    expect(result).toBeNull();
  });
});
