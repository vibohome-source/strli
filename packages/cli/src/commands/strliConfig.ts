/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import type { CommandModule } from 'yargs';
import {
  clearStrliProviderConfig,
  describeStrliProviderConfig,
  getStrliProviderPath,
  loadStrliFallbackProviderConfig,
  loadStrliProviderConfig,
  normalizeStrliBaseUrl,
  OpenAiContentGenerator,
  saveStrliProviderConfig,
  STRLI_PROVIDER_DEFAULTS,
  fetchStrliModels,
  getStrliProviderPreset,
  loadStrliProviderConfigForEndpoint,
  resolveStrliLocalProviderPreset,
} from '@google/gemini-cli-core';
import { initializeOutputListenersAndFlush } from '../gemini.js';

function writeOutput(value: string): void {
  process.stdout.write(value + '\n');
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function readKey(filename?: string): string {
  if (!filename && process.stdin.isTTY)
    throw new Error('请在交互式模型配置中输入密钥，或通过管道提供标准输入。');
  const fd = filename
    ? fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    : 0;
  try {
    if (filename) {
      const info = fs.fstatSync(fd);
      if (
        !info.isFile() ||
        info.size > 16384 ||
        (info.mode & 0o077) !== 0 ||
        (process.getuid && info.uid !== process.getuid())
      ) {
        throw new Error(
          '密钥文件必须归当前用户所有，权限为 0600，大小不超过 16 KiB。',
        );
      }
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for (;;) {
      const buffer = Buffer.alloc(4096);
      const count = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!count) break;
      size += count;
      if (size > 16384) throw new Error('密钥输入过长。');
      chunks.push(buffer.subarray(0, count));
    }
    return Buffer.concat(chunks).toString('utf8').trim();
  } finally {
    if (filename) fs.closeSync(fd);
  }
}

export function showStrliConfig(): void {
  const config = loadStrliProviderConfig(false);
  const fallback = config ? loadStrliFallbackProviderConfig(config) : undefined;
  writeOutput(
    JSON.stringify(
      {
        path: getStrliProviderPath(),
        configured: Boolean(config),
        ...(config ? describeStrliProviderConfig(config) : {}),
        ...(fallback
          ? { fallbackProvider: describeStrliProviderConfig(fallback) }
          : {}),
      },
      null,
      2,
    ),
  );
}

export const strliConfigCommand: CommandModule = {
  command: 'config [action]',
  describe: '配置 OpenAI 兼容模型服务，不使用 Google 登录。',
  builder: (yargs) =>
    yargs
      .middleware((argv) => {
        initializeOutputListenersAndFlush();
        argv['isCommand'] = true;
      })
      .positional('action', {
        type: 'string',
        choices: ['show', 'set', 'test', 'clear'],
        default: 'show',
      })
      .option('base-url', {
        type: 'string',
        description: '模型服务 Base URL，可包含 /v1',
      })
      .option('model', { type: 'string', description: '模型 ID' })
      .option('api-key-file', {
        type: 'string',
        description: '从本人可读的 0600 文件读取密钥',
      })
      .option('api-key-stdin', {
        type: 'boolean',
        description: '从标准输入读取密钥',
      })
      .option('clear-key', {
        type: 'boolean',
        description: '清除密钥，适用于无鉴权服务',
      })
      .option('context-window', {
        type: 'number',
        description: '模型上下文窗口大小，单位 tokens',
      })
      .option('timeout', {
        type: 'number',
        description: '每次模型请求的总超时秒数',
      })
      .option('embedding-model', {
        type: 'string',
        description: '可选的向量模型 ID',
      })
      .version(false),
  handler: async (argv) => {
    if (argv['action'] === 'clear') {
      clearStrliProviderConfig();
      writeOutput('模型配置已清除。');
      return;
    }
    if (argv['action'] === 'set') {
      const existing = loadStrliProviderConfig(false);
      const baseUrl = normalizeStrliBaseUrl(
        isString(argv['baseUrl'])
          ? argv['baseUrl']
          : (existing?.baseUrl ?? STRLI_PROVIDER_DEFAULTS.baseUrl),
      );
      const file = isString(argv['apiKeyFile'])
        ? argv['apiKeyFile']
        : undefined;
      const stdin = argv['apiKeyStdin'] === true;
      if (
        [Boolean(file), stdin, argv['clearKey'] === true].filter(Boolean)
          .length > 1
      )
        throw new Error('密钥文件、标准输入和清除密钥选项只能选择一种。');
      const apiKey =
        file || stdin
          ? readKey(file)
          : argv['clearKey'] === true
            ? ''
            : baseUrl === existing?.baseUrl
              ? existing.apiKey
              : '';
      saveStrliProviderConfig({
        version: 1,
        baseUrl,
        apiKey,
        model: isString(argv['model'])
          ? argv['model']
          : (existing?.model ?? STRLI_PROVIDER_DEFAULTS.model),
        contextWindow:
          argv['contextWindow'] ??
          existing?.contextWindow ??
          STRLI_PROVIDER_DEFAULTS.contextWindow,
        timeoutSeconds:
          argv['timeout'] ??
          existing?.timeoutSeconds ??
          STRLI_PROVIDER_DEFAULTS.timeoutSeconds,
        ...(isString(argv['embeddingModel'])
          ? { embeddingModel: argv['embeddingModel'] }
          : existing?.embeddingModel
            ? { embeddingModel: existing.embeddingModel }
            : {}),
      });
      showStrliConfig();
      return;
    }
    if (argv['action'] === 'test') {
      const provider = loadStrliProviderConfig()!;
      const start = Date.now();
      const result = await new OpenAiContentGenerator(provider).generateContent(
        {
          model: provider.model,
          contents: [
            { role: 'user', parts: [{ text: 'Reply with exactly OK.' }] },
          ],
        },
      );
      writeOutput(
        JSON.stringify(
          {
            ok: Boolean(result.text?.trim()),
            model: provider.model,
            latencyMs: Date.now() - start,
            reply: result.text ?? '',
          },
          null,
          2,
        ),
      );
      if (!result.text?.trim()) throw new Error('模型接口没有返回测试回答。');
      return;
    }
    showStrliConfig();
  },
};

export const strliModelsCommand: CommandModule = {
  command: 'models',
  describe:
    '读取模型列表（默认当前服务或 NVIDIA Build，支持 --source local）。',
  builder: (yargs) =>
    yargs
      .middleware((argv) => {
        initializeOutputListenersAndFlush();
        argv['isCommand'] = true;
      })
      .option('source', {
        type: 'string',
        choices: ['nvidia', 'local', 'current'],
        description: '模型列表来源',
      })
      .option('base-url', {
        type: 'string',
        description: '读取指定的本地或 OpenAI 兼容服务',
      })
      .version(false),
  handler: async (argv) => {
    const rawSource = isString(argv['source']) ? argv['source'] : undefined;
    const existing = loadStrliProviderConfig(false);
    const provider =
      rawSource === 'current'
        ? loadStrliProviderConfig()!
        : rawSource === 'local'
          ? await resolveStrliLocalProviderPreset()
          : rawSource === 'nvidia'
            ? getStrliProviderPreset('nvidia')
            : (existing ?? getStrliProviderPreset('nvidia'));
    const baseUrl = isString(argv['baseUrl'])
      ? normalizeStrliBaseUrl(argv['baseUrl'])
      : provider.baseUrl;
    const target =
      baseUrl === provider.baseUrl
        ? provider
        : (loadStrliProviderConfigForEndpoint(baseUrl) ?? {
            baseUrl,
            apiKey: '',
          });
    const result = await fetchStrliModels(target);
    writeOutput(
      JSON.stringify(
        {
          ...result,
          configuredModel:
            baseUrl === provider.baseUrl
              ? provider.model || undefined
              : undefined,
        },
        null,
        2,
      ),
    );
  },
};
