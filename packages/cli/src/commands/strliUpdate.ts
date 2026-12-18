/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as readline from 'node:readline/promises';
import process from 'node:process';
import type { CommandModule } from 'yargs';
import { initializeOutputListenersAndFlush } from '../gemini.js';
import {
  applyStrliUpdate,
  checkStrliUpdate,
  type StrliUpdateSource,
} from '../services/strliUpdater.js';

function writeOut(message: string): void {
  process.stdout.write(`${message}\n`);
}

function writeErr(message: string): void {
  process.stderr.write(`${message}\n`);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export const strliUpdateCommand: CommandModule = {
  command: 'update',
  describe: '检查并在线更新 Strli Agent。',
  builder: (yargs) =>
    yargs
      .middleware((argv) => {
        initializeOutputListenersAndFlush();
        argv['isCommand'] = true;
      })
      .option('check', {
        type: 'boolean',
        default: false,
        description: '仅检查更新状态，不执行下载或安装',
      })
      .option('force', {
        type: 'boolean',
        default: false,
        description: '即使当前已是最新版本也强制重新下载并覆盖安装',
      })
      .option('yes', {
        alias: 'y',
        type: 'boolean',
        default: false,
        description: '跳过交互确认直接执行更新',
      })
      .option('base-url', {
        type: 'string',
        description: '自定义发布服务 Base URL（默认 https://zx.strli.com）',
      })
      .option('source', {
        type: 'string',
        choices: ['strlios', 'github'],
        default: 'strlios',
        description: '更新来源（strlios 或 github）',
      })
      .version(false),
  handler: async (argv) => {
    const checkOnly = Boolean(argv['check']);
    const force = Boolean(argv['force']);
    const assumeYes = Boolean(argv['yes']);
    const baseUrl = isString(argv['baseUrl']) ? argv['baseUrl'] : undefined;
    const source = (
      argv['source'] === 'github' ? 'github' : 'strlios'
    ) as StrliUpdateSource;

    const result = await checkStrliUpdate({
      source,
      baseUrl,
      timeoutMs: 10000,
    });

    writeOut(`当前版本: ${result.currentVersion}`);
    writeOut(`最新版本: ${result.latestDisplayVersion}`);
    writeOut(
      `更新源:   ${result.source === 'github' ? 'GitHub Releases' : result.baseUrl}`,
    );
    if (result.artifact) {
      const sizeText = result.artifact.sizeHuman
        ? ` (${result.artifact.sizeHuman})`
        : '';
      writeOut(`安装包:   ${result.artifact.filename}${sizeText}`);
    }
    writeOut(
      `安装目录: ${result.installContext.installRoot ?? '源码目录'} (${result.installContext.mode})`,
    );

    if (checkOnly) {
      writeOut(
        result.hasUpdate
          ? '状态: 发现可用新版本。'
          : '状态: 当前已是最新版本。',
      );
      return;
    }

    if (!result.hasUpdate && !force) {
      writeOut('当前已是最新版本，无需更新。');
      return;
    }

    if (result.installContext.mode !== 'tarball-writable') {
      writeErr(
        `当前安装模式 (${result.installContext.mode}) 无法在当前权限下原地替换，请运行:\n  ${result.manualCommand ?? 'install.sh'}`,
      );
      process.exitCode = 1;
      return;
    }

    if (!assumeYes && process.stdin.isTTY && process.stdout.isTTY) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        const answer = await rl.question(
          `确认更新 Strli Agent ${result.currentVersion} → ${result.latestDisplayVersion}? [y/N] `,
        );
        const normalized = answer.trim().toLowerCase();
        if (normalized !== 'y' && normalized !== 'yes') {
          writeOut('已取消更新。');
          return;
        }
      } finally {
        rl.close();
      }
    } else if (!assumeYes && !process.stdin.isTTY) {
      writeErr('非交互终端请附加 --yes (-y) 参数确认更新。');
      process.exitCode = 1;
      return;
    }

    writeOut(`正在下载并校验 ${result.artifact?.filename ?? ''}...`);
    const applied = await applyStrliUpdate(result);
    writeOut(
      `更新完成: ${applied.previousVersion} → ${applied.newVersion} (${applied.installRoot})`,
    );
  },
};
