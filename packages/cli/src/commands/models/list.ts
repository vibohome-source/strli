/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CommandModule } from 'yargs';
import {
  type Config,
  tokenLimit,
  outputTokenLimit,
  DEFAULT_TOKEN_LIMIT,
  loadStrliProviderConfig,
  fetchStrliModels,
  resolveStrliLocalProviderPreset,
} from '@google/gemini-cli-core';
import type { LoadedSettings } from '../../config/settings.js';
import type { CliArgs } from '../../config/config.js';
import { buildAvailableModels } from '../../acp/acpUtils.js';
import { exitCli } from '../utils.js';

export interface ModelListing {
  modelId: string;
  id: string;
  name: string;
  displayName: string;
  description: string;
  tier?: string;
  contextLimits: {
    inputTokens: number;
    outputTokens?: number;
  };
}

export interface HandleListModelsOptions {
  outputFormat?: 'text' | 'json';
  loadedSettings?: LoadedSettings;
  argv?: Partial<CliArgs>;
}

export function getModelListings(
  config: Config,
  settings: LoadedSettings,
): ModelListing[] {
  const { availableModels } = buildAvailableModels(config, settings);

  return (availableModels ?? []).map((m) => {
    const inputTokens = tokenLimit(m.modelId) ?? DEFAULT_TOKEN_LIMIT;
    const outputTokens = outputTokenLimit(m.modelId);
    return {
      modelId: m.modelId,
      id: m.modelId,
      name: m.name ?? m.modelId,
      displayName: m.name ?? m.modelId,
      description: m.description ?? '',
      contextLimits: {
        inputTokens,
        ...(outputTokens !== undefined ? { outputTokens } : {}),
      },
    };
  });
}

export async function handleList(
  options?: HandleListModelsOptions,
): Promise<void> {
  const provider =
    loadStrliProviderConfig(false) ?? (await resolveStrliLocalProviderPreset());
  const catalog = await fetchStrliModels(provider);
  process.stdout.write(
    options?.outputFormat === 'json'
      ? JSON.stringify(catalog, null, 2) + '\n'
      : `服务地址：${provider.baseUrl}\n${catalog.models.map((model) => model.id).join('\n')}\n`,
  );
}

interface ListArgs extends Partial<CliArgs> {
  'output-format'?: string;
  loadedSettings?: LoadedSettings;
}

export const listCommand: CommandModule<object, ListArgs> = {
  command: ['$0', 'list'],
  describe: 'Lists available models.',
  builder: (yargs) =>
    yargs.option('output-format', {
      alias: 'o',
      type: 'string',
      describe: 'The format of the CLI output.',
      choices: ['text', 'json'],
      default: 'text',
    }),
  handler: async (argv) => {
    const outputFormat = argv['output-format'] === 'json' ? 'json' : 'text';
    let exitCode: number | undefined;
    try {
      await handleList({
        outputFormat,
        loadedSettings: argv.loadedSettings,
        argv,
      });
    } catch (error) {
      process.stderr.write(
        'Error: ' +
          (error instanceof Error
            ? error.stack || error.message
            : String(error)) +
          '\n',
      );
      process.exitCode = 1;
      exitCode = 1;
    } finally {
      if (exitCode !== undefined) {
        await exitCli(exitCode);
      } else {
        await exitCli();
      }
    }
  },
};
