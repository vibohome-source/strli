/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { modelCommand } from './modelCommand.js';
import { type CommandContext } from './types.js';
import { createMockCommandContext } from '../../test-utils/mockCommandContext.js';
import {
  AuthType,
  type Config,
  loadStrliProviderConfig,
  saveStrliProviderConfig,
  fetchStrliModels,
} from '@google/gemini-cli-core';
import { MessageType } from '../types.js';

vi.mock('@google/gemini-cli-core', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@google/gemini-cli-core')>();
  return {
    ...actual,
    loadStrliProviderConfig: vi.fn(),
    saveStrliProviderConfig: vi.fn(),
    fetchStrliModels: vi.fn(),
  };
});

describe('modelCommand', () => {
  let mockContext: CommandContext;

  beforeEach(() => {
    vi.clearAllMocks();
    mockContext = createMockCommandContext();
    vi.mocked(loadStrliProviderConfig).mockReturnValue({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'qwen-default',
      contextWindow: 32768,
      timeoutSeconds: 60,
      apiKey: 'test-key',
    });
  });

  it('should return a dialog action to open the auth/provider dialog when no args', async () => {
    if (!modelCommand.action) {
      throw new Error('The model command must have an action.');
    }

    const result = await modelCommand.action(mockContext, '');

    expect(result).toEqual({
      type: 'dialog',
      dialog: 'auth',
    });
  });

  describe('manage subcommand', () => {
    it('should return a dialog action to open the auth/provider dialog', async () => {
      const manageCommand = modelCommand.subCommands?.find(
        (c) => c.name === 'manage',
      );
      expect(manageCommand).toBeDefined();

      const result = await manageCommand!.action!(mockContext, '');

      expect(result).toEqual({
        type: 'dialog',
        dialog: 'auth',
      });
    });
  });

  describe('set subcommand', () => {
    it('should save the model to provider config and refresh auth', async () => {
      const setCommand = modelCommand.subCommands?.find(
        (c) => c.name === 'set',
      );
      expect(setCommand).toBeDefined();

      const mockSetModel = vi.fn();
      const mockRefreshAuth = vi.fn().mockResolvedValue(undefined);
      mockContext.services.agentContext = {
        setModel: mockSetModel,
        refreshAuth: mockRefreshAuth,
        get config() {
          return this;
        },
      } as unknown as Config;

      await setCommand!.action!(mockContext, 'qwen-custom');

      expect(saveStrliProviderConfig).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'qwen-custom' }),
      );
      expect(mockSetModel).toHaveBeenCalledWith('qwen-custom');
      expect(mockRefreshAuth).toHaveBeenCalledWith(AuthType.STRLI_API);
      expect(mockContext.ui.addItem).toHaveBeenCalledWith(
        expect.objectContaining({
          type: MessageType.INFO,
          text: '模型已保存：qwen-custom',
        }),
      );
    });

    it('should show error if no model name is provided', async () => {
      const setCommand = modelCommand.subCommands?.find(
        (c) => c.name === 'set',
      );
      await setCommand!.action!(mockContext, '');

      expect(mockContext.ui.addItem).toHaveBeenCalledWith(
        expect.objectContaining({
          type: MessageType.ERROR,
          text: expect.stringContaining('Usage: /model set <model-name>'),
        }),
      );
    });

    it('should show usage error if only --persist flag is provided without a model name', async () => {
      const setCommand = modelCommand.subCommands?.find(
        (c) => c.name === 'set',
      );
      await setCommand?.action?.(mockContext, '--persist');

      expect(saveStrliProviderConfig).not.toHaveBeenCalled();
      expect(mockContext.ui.addItem).toHaveBeenCalledWith(
        expect.objectContaining({
          type: MessageType.ERROR,
          text: expect.stringContaining('Usage: /model set <model-name>'),
        }),
      );
    });

    it('should provide completion suggestions from active provider catalog', async () => {
      const setCommand = modelCommand.subCommands?.find(
        (c) => c.name === 'set',
      );
      vi.mocked(fetchStrliModels).mockResolvedValue({
        models: [
          { id: 'qwen-32b', source: 'remote' },
          { id: 'qwen-72b', source: 'remote' },
          { id: 'llama-8b', source: 'remote' },
        ],
        warning: undefined,
      } as unknown as Awaited<ReturnType<typeof fetchStrliModels>>);

      const suggestions = await setCommand?.completion?.(mockContext, 'qwen-');
      expect(suggestions).toEqual(['qwen-32b', 'qwen-72b']);
    });
  });

  it('should forward arguments directly on /model <model-name> to set subcommand', async () => {
    const mockSetModel = vi.fn();
    const mockRefreshAuth = vi.fn().mockResolvedValue(undefined);
    mockContext.services.agentContext = {
      setModel: mockSetModel,
      refreshAuth: mockRefreshAuth,
      get config() {
        return this;
      },
    } as unknown as Config;

    await modelCommand.action?.(mockContext, 'deepseek-r1');

    expect(mockSetModel).toHaveBeenCalledWith('deepseek-r1');
    expect(mockContext.ui.addItem).toHaveBeenCalledWith(
      expect.objectContaining({
        type: MessageType.INFO,
        text: '模型已保存：deepseek-r1',
      }),
    );
  });

  it('should have the correct name and description', () => {
    expect(modelCommand.name).toBe('model');
    expect(modelCommand.description).toBe('Manage model configuration');
  });
});
