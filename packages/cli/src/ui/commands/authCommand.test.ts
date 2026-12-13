/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authCommand } from './authCommand.js';
import { type CommandContext } from './types.js';
import { createMockCommandContext } from '../../test-utils/mockCommandContext.js';
import { SettingScope } from '../../config/settings.js';
import type { GeminiClient } from '@google/gemini-cli-core';

vi.mock('@google/gemini-cli-core', async () => {
  const actual = await vi.importActual('@google/gemini-cli-core');
  return {
    ...actual,
    clearStrliProviderConfig: vi.fn(),
  };
});

describe('authCommand', () => {
  let mockContext: CommandContext;

  beforeEach(() => {
    mockContext = createMockCommandContext({
      services: {
        agentContext: {
          geminiClient: {
            stripThoughtsFromHistory: vi.fn(),
          },
        },
      },
    });
    // Add setValue mock to settings
    mockContext.services.settings.setValue = vi.fn();
    vi.clearAllMocks();
  });

  it('should have subcommands: signin and signout', () => {
    expect(authCommand.subCommands).toBeDefined();
    expect(authCommand.subCommands).toHaveLength(2);
    expect(authCommand.subCommands?.[0]?.name).toBe('signin');
    expect(authCommand.subCommands?.[0]?.altNames).toContain('login');
    expect(authCommand.subCommands?.[1]?.name).toBe('signout');
    expect(authCommand.subCommands?.[1]?.altNames).toContain('logout');
  });

  it('should return a dialog action to open the auth dialog when called with no args', () => {
    if (!authCommand.action) {
      throw new Error('The auth command must have an action.');
    }

    const result = authCommand.action(mockContext, '');

    expect(result).toEqual({
      type: 'dialog',
      dialog: 'auth',
    });
  });

  it('should have the correct name, alias, and description', () => {
    expect(authCommand.name).toBe('provider');
    expect(authCommand.altNames).toEqual(['auth']);
    expect(authCommand.description).toBe(
      '模型服务配置（地址、模型、上下文窗口和 API Key）',
    );
  });

  describe('auth signin subcommand', () => {
    it('should return auth dialog action', () => {
      const loginCommand = authCommand.subCommands?.[0];
      expect(loginCommand?.name).toBe('signin');
      const result = loginCommand!.action!(mockContext, '');
      expect(result).toEqual({ type: 'dialog', dialog: 'auth' });
    });
  });

  describe('strli distribution', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    it('should expose provider as the primary command with auth as an alias', async () => {
      vi.resetModules();
      vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
      const { authCommand: strliCommand } = await import('./authCommand.js');

      expect(strliCommand.name).toBe('provider');
      expect(strliCommand.altNames).toEqual(['auth']);
      expect(strliCommand.description).toBe(
        '模型服务配置（地址、模型、上下文窗口和 API Key）',
      );
      expect(strliCommand.subCommands).toHaveLength(2);
      expect(strliCommand.subCommands?.[0]?.description).toBe(
        '配置模型服务地址、模型名称和密钥',
      );
      expect(strliCommand.subCommands?.[1]?.description).toBe(
        '清除已保存的模型服务配置和密钥',
      );
      expect(strliCommand.action).toBeDefined();
    });

    it('should still resolve the legacy /auth alias', async () => {
      vi.resetModules();
      vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
      const { authCommand: strliCommand } = await import('./authCommand.js');
      const { parseSlashCommand } = await import('../../utils/commands.js');

      const parsed = parseSlashCommand('/auth', [strliCommand]);

      expect(parsed.commandToExecute).toBe(strliCommand);
      expect(parsed.canonicalPath).toEqual(['provider']);
      expect(parsed.args).toBe('');
    });
  });

  describe('auth signout subcommand', () => {
    it('should clear saved provider config', async () => {
      const logoutCommand = authCommand.subCommands?.[1];
      expect(logoutCommand?.name).toBe('signout');

      const { clearStrliProviderConfig } = await import(
        '@google/gemini-cli-core'
      );

      await logoutCommand!.action!(mockContext, '');

      expect(clearStrliProviderConfig).toHaveBeenCalledOnce();
    });

    it('should clear selectedAuthType setting', async () => {
      const logoutCommand = authCommand.subCommands?.[1];

      await logoutCommand!.action!(mockContext, '');

      expect(mockContext.services.settings.setValue).toHaveBeenCalledWith(
        SettingScope.User,
        'security.auth.selectedType',
        undefined,
      );
    });

    it('should strip thoughts from history', async () => {
      const logoutCommand = authCommand.subCommands?.[1];
      const mockStripThoughts = vi.fn();
      const mockClient = {
        stripThoughtsFromHistory: mockStripThoughts,
      } as unknown as GeminiClient;
      if (mockContext.services.agentContext?.config) {
        mockContext.services.agentContext.config.getGeminiClient = vi.fn(
          () => mockClient,
        );
      }

      await logoutCommand!.action!(mockContext, '');

      expect(
        mockContext.services.agentContext?.geminiClient
          .stripThoughtsFromHistory,
      ).toHaveBeenCalled();
    });

    it('should return logout action to signal explicit state change', async () => {
      const logoutCommand = authCommand.subCommands?.[1];
      const result = await logoutCommand!.action!(mockContext, '');

      expect(result).toEqual({ type: 'logout' });
    });

    it('should handle missing config gracefully', async () => {
      const logoutCommand = authCommand.subCommands?.[1];
      mockContext.services.agentContext = null;

      const result = await logoutCommand!.action!(mockContext, '');

      expect(result).toEqual({ type: 'logout' });
    });
  });
});
