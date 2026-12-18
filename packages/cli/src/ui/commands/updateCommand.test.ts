/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockCommandContext } from '../../test-utils/mockCommandContext.js';
import type { CommandContext } from './types.js';
import { updateCommand } from './updateCommand.js';
import {
  applyStrliUpdate,
  checkStrliUpdate,
  type StrliUpdateCheckResult,
} from '../../services/strliUpdater.js';

vi.mock('../../services/strliUpdater.js', () => ({
  checkStrliUpdate: vi.fn(),
  applyStrliUpdate: vi.fn(),
}));

const mockCheckStrliUpdate = vi.mocked(checkStrliUpdate);
const mockApplyStrliUpdate = vi.mocked(applyStrliUpdate);

describe('updateCommand', () => {
  let context: CommandContext;

  const sampleUpdateResult: StrliUpdateCheckResult = {
    currentVersion: '0.6.0',
    latestVersion: '0.6.1',
    latestDisplayVersion: '0.6.1~strli1',
    hasUpdate: true,
    source: 'strlios',
    baseUrl: 'https://zx.strli.com',
    artifact: {
      filename: 'strli-agent_0.6.1~strli1_amd64.tar.gz',
      version: '0.6.1~strli1',
      sizeHuman: '10.8 MB',
      sha256: 'a'.repeat(64),
      downloadUrl:
        'https://zx.strli.com/static/packages/strli-agent_0.6.1~strli1_amd64.tar.gz',
    },
    installContext: {
      mode: 'tarball-writable',
      installRoot: '/home/user/.local/lib/strli-agent',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    context = createMockCommandContext({
      invocation: {
        raw: '/update',
        name: 'update',
        args: '',
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports /update check without modifying files', async () => {
    mockCheckStrliUpdate.mockResolvedValue(sampleUpdateResult);
    const checkSub = updateCommand.subCommands?.find(
      (cmd) => cmd.name === 'check',
    );
    expect(checkSub).toBeDefined();

    const result = await checkSub?.action?.(context, '');
    expect(result).toEqual(
      expect.objectContaining({
        type: 'message',
        messageType: 'info',
      }),
    );
    if (result && result.type === 'message') {
      expect(result.content).toContain('0.6.0');
      expect(result.content).toContain('0.6.1~strli1');
      expect(result.content).toContain('发现新版本');
    }
    expect(mockApplyStrliUpdate).not.toHaveBeenCalled();
  });

  it('reports up-to-date when no update exists and --force is not passed', async () => {
    mockCheckStrliUpdate.mockResolvedValue({
      ...sampleUpdateResult,
      latestVersion: '0.6.0',
      latestDisplayVersion: '0.6.0~strli1',
      hasUpdate: false,
    });

    const result = await updateCommand.action?.(context, '');
    expect(result).toEqual(
      expect.objectContaining({
        type: 'message',
        messageType: 'info',
      }),
    );
    if (result && result.type === 'message') {
      expect(result.content).toContain('当前已是最新版本');
    }
  });

  it('prints manual upgrade command for readonly/system installs', async () => {
    mockCheckStrliUpdate.mockResolvedValue({
      ...sampleUpdateResult,
      installContext: {
        mode: 'tarball-readonly',
        installRoot: '/usr/local/lib/strli-agent',
      },
      manualCommand: 'sudo strli update',
    });

    const result = await updateCommand.action?.(context, '');
    expect(result).toEqual(
      expect.objectContaining({
        type: 'message',
        messageType: 'info',
      }),
    );
    if (result && result.type === 'message') {
      expect(result.content).toContain('sudo strli update');
    }
    expect(mockApplyStrliUpdate).not.toHaveBeenCalled();
  });

  it('asks for confirmation before applying writable update, then applies when confirmed', async () => {
    mockCheckStrliUpdate.mockResolvedValue(sampleUpdateResult);
    const confirmResult = await updateCommand.action?.(context, '');
    expect(confirmResult).toEqual(
      expect.objectContaining({
        type: 'confirm_action',
        originalInvocation: { raw: '/update' },
      }),
    );
    expect(mockApplyStrliUpdate).not.toHaveBeenCalled();

    context.overwriteConfirmed = true;
    mockApplyStrliUpdate.mockResolvedValue({
      previousVersion: '0.6.0',
      newVersion: '0.6.1',
      installRoot: '/home/user/.local/lib/strli-agent',
      preservedBundledNode: false,
    });

    const appliedResult = await updateCommand.action?.(context, '');
    expect(mockApplyStrliUpdate).toHaveBeenCalledWith(sampleUpdateResult);
    expect(appliedResult).toEqual(
      expect.objectContaining({
        type: 'message',
        messageType: 'info',
      }),
    );
    if (appliedResult && appliedResult.type === 'message') {
      expect(appliedResult.content).toContain('0.6.0 → 0.6.1');
      expect(appliedResult.content).toContain('重启 strli');
    }
  });
});
