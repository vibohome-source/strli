/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import type { CommandModule } from 'yargs';
import {
  clearStrliSearchConfig,
  describeStrliSearchConfig,
  executeStrliWebSearch,
  getStrliSearchConfigPath,
  isStrliSearchProvider,
  loadStrliSearchConfig,
  resolveEffectiveStrliSearchConfig,
  saveStrliSearchConfig,
  STRLI_SEARCH_DEFAULTS,
  STRLI_SEARCH_PROVIDERS,
} from '@google/gemini-cli-core';
import { initializeOutputListenersAndFlush } from '../gemini.js';

function writeOutput(value: string): void {
  process.stdout.write(value + '\n');
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readKey(filename?: string): string {
  if (!filename && process.stdin.isTTY) {
    throw new Error('请通过 --api-key-stdin 管道或 --api-key-file 提供搜索 API Key。');
  }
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

export function showStrliSearch(): void {
  const stored = loadStrliSearchConfig(false);
  const effective = resolveEffectiveStrliSearchConfig();
  writeOutput(
    JSON.stringify(
      {
        path: getStrliSearchConfigPath(),
        configured: Boolean(stored),
        ...(stored ? { stored: describeStrliSearchConfig(stored) } : {}),
        effective: describeStrliSearchConfig(effective),
      },
      null,
      2,
    ),
  );
}

export const strliSearchCommand: CommandModule = {
  command: 'search [action] [query]',
  describe: '配置或测试 Strli 内置联网搜索后端（默认 Bing RSS 免 Key）。',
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
      .positional('query', {
        type: 'string',
        description: '用于 search test 的测试搜索词',
      })
      .option('provider', {
        type: 'string',
        choices: [...STRLI_SEARCH_PROVIDERS],
        description:
          '搜索后端（auto / bing / searxng / tavily / serper / brave / google-cse）',
      })
      .option('base-url', {
        type: 'string',
        description: 'SearXNG 服务地址（如 http://127.0.0.1:8080）',
      })
      .option('cx', {
        type: 'string',
        description: 'Google Custom Search 搜索引擎 ID (cx)',
      })
      .option('api-key-file', {
        type: 'string',
        description: '从本人可读的 0600 文件读取搜索 API Key',
      })
      .option('api-key-stdin', {
        type: 'boolean',
        description: '从标准输入读取搜索 API Key',
      })
      .option('clear-key', {
        type: 'boolean',
        description: '清除已保存的搜索 API Key',
      })
      .option('max-results', {
        type: 'number',
        description: '单次搜索最多返回条目数（1-20）',
      })
      .option('timeout', {
        type: 'number',
        description: '搜索请求超时秒数（3-60）',
      })
      .version(false),
  handler: async (argv) => {
    const action = argv['action'];
    if (action === 'clear') {
      clearStrliSearchConfig();
      writeOutput('搜索配置已清除，恢复默认自动策略。');
      return;
    }

    if (action === 'set') {
      const existing = loadStrliSearchConfig(false);
      const rawProvider = isString(argv['provider'])
        ? argv['provider']
        : (existing?.provider ?? STRLI_SEARCH_DEFAULTS.provider);
      if (!isStrliSearchProvider(rawProvider)) {
        throw new Error(`不支持的搜索后端：${rawProvider}`);
      }

      const file = isString(argv['apiKeyFile'])
        ? argv['apiKeyFile']
        : undefined;
      const stdin = argv['apiKeyStdin'] === true;
      if (
        [Boolean(file), stdin, argv['clearKey'] === true].filter(Boolean)
          .length > 1
      ) {
        throw new Error('密钥文件、标准输入和清除密钥选项只能选择一种。');
      }

      const apiKey =
        file || stdin
          ? readKey(file)
          : argv['clearKey'] === true
            ? ''
            : existing?.apiKey ?? '';

      const baseUrl = isString(argv['baseUrl'])
        ? argv['baseUrl']
        : existing?.baseUrl;
      const cx = isString(argv['cx']) ? argv['cx'] : existing?.cx;
      const maxResults = isNumber(argv['maxResults'])
        ? argv['maxResults']
        : (existing?.maxResults ?? STRLI_SEARCH_DEFAULTS.maxResults);
      const timeoutSeconds = isNumber(argv['timeout'])
        ? argv['timeout']
        : (existing?.timeoutSeconds ?? STRLI_SEARCH_DEFAULTS.timeoutSeconds);

      saveStrliSearchConfig({
        version: 1,
        provider: rawProvider,
        ...(baseUrl ? { baseUrl } : {}),
        ...(apiKey ? { apiKey } : {}),
        ...(cx ? { cx } : {}),
        maxResults,
        timeoutSeconds,
      });
      showStrliSearch();
      return;
    }

    if (action === 'test') {
      const query =
        isString(argv['query']) && argv['query'].trim()
          ? argv['query'].trim()
          : 'Debian 13 trixie';
      const start = Date.now();
      const result = await executeStrliWebSearch(query);
      writeOutput(
        JSON.stringify(
          {
            ok: result.items.length > 0,
            provider: result.provider,
            query,
            count: result.items.length,
            latencyMs: Date.now() - start,
            ...(result.answer ? { answer: result.answer } : {}),
            results: result.items.slice(0, 5),
          },
          null,
          2,
        ),
      );
      if (result.items.length === 0) {
        throw new Error(`搜索后端 ${result.provider} 未返回任何搜索结果。`);
      }
      return;
    }

    showStrliSearch();
  },
};
