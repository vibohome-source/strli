/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Text } from 'ink';
import {
  CommandKind,
  type SlashCommand,
  type CommandContext,
  type SlashCommandActionReturn,
} from './types.js';
import { MessageType } from '../types.js';
import { theme } from '../semantic-colors.js';
import {
  applyStrliUpdate,
  checkStrliUpdate,
  type StrliUpdateCheckResult,
  type StrliUpdateSource,
} from '../../services/strliUpdater.js';

interface ParsedUpdateArgs {
  checkOnly: boolean;
  force: boolean;
  source?: StrliUpdateSource;
  baseUrl?: string;
  error?: string;
}

function parseUpdateArgs(
  rawArgs: string,
  defaultCheckOnly = false,
): ParsedUpdateArgs {
  const tokens = rawArgs.trim().split(/\s+/).filter(Boolean);
  const parsed: ParsedUpdateArgs = {
    checkOnly: defaultCheckOnly,
    force: false,
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === 'check' || token === '--check') {
      parsed.checkOnly = true;
    } else if (token === '--force') {
      parsed.force = true;
    } else if (token.startsWith('--source=')) {
      const value = token.slice('--source='.length);
      if (value === 'strlios' || value === 'github') {
        parsed.source = value;
      } else {
        parsed.error = `不支持的更新源 "${value}"，请使用 strlios 或 github。`;
        return parsed;
      }
    } else if (token === '--source') {
      const value = tokens[i + 1];
      if (!value) {
        parsed.error = '缺少 --source 参数值，请使用 strlios 或 github。';
        return parsed;
      }
      if (value === 'strlios' || value === 'github') {
        parsed.source = value;
      } else {
        parsed.error = `不支持的更新源 "${value}"，请使用 strlios 或 github。`;
        return parsed;
      }
      i += 1;
    } else if (token.startsWith('--base-url=')) {
      const value = token.slice('--base-url='.length);
      if (!value) {
        parsed.error = '缺少 --base-url 参数值。';
        return parsed;
      }
      parsed.baseUrl = value;
    } else if (token === '--base-url') {
      const value = tokens[i + 1];
      if (!value) {
        parsed.error = '缺少 --base-url 参数值。';
        return parsed;
      }
      parsed.baseUrl = value;
      i += 1;
    } else {
      parsed.error = `未知参数 "${token}"。用法: /update [check] [--force] [--source strlios|github] [--base-url <url>]`;
      return parsed;
    }
  }

  return parsed;
}

function formatCheckDetails(result: StrliUpdateCheckResult): string {
  const lines = [
    `当前版本: ${result.currentVersion}`,
    `最新发布版本: ${result.latestDisplayVersion}`,
    `更新源: ${result.source === 'github' ? 'GitHub Releases' : result.baseUrl}`,
  ];
  if (result.artifact) {
    const sizeText = result.artifact.sizeHuman
      ? ` (${result.artifact.sizeHuman})`
      : '';
    lines.push(`匹配安装包: ${result.artifact.filename}${sizeText}`);
    if (result.artifact.sha256) {
      lines.push(`SHA-256: ${result.artifact.sha256.slice(0, 16)}...`);
    }
  }
  lines.push(
    `安装目录: ${result.installContext.installRoot ?? '源码目录'} (${result.installContext.mode})`,
  );

  if (result.hasUpdate) {
    if (result.installContext.mode === 'tarball-writable') {
      lines.push('状态: 发现新版本，可直接输入 /update 确认在线升级。');
    } else {
      lines.push(
        `状态: 发现新版本。请退出后运行以下升级命令:\n  ${result.manualCommand ?? 'install.sh'}`,
      );
    }
  } else {
    lines.push('状态: 当前已是最新版本。');
  }
  return lines.join('\n');
}

function getReadonlyReason(result: StrliUpdateCheckResult): string {
  switch (result.installContext.mode) {
    case 'source-checkout':
      return '当前从 Git 源码目录运行，禁止自动覆盖源码文件。';
    case 'deb-managed':
      return '当前通过 Debian (.deb) 包安装，请通过系统安装脚本升级以保持 dpkg 状态一致。';
    case 'tarball-readonly':
      return '当前安装目录无写权限，无法在交互界面内直接替换。';
    case 'tarball-writable':
      return '';
    default:
      return '';
  }
}

async function runUpdateCommand(
  context: CommandContext,
  defaultCheckOnly = false,
): Promise<SlashCommandActionReturn> {
  const args = parseUpdateArgs(
    context.invocation?.args ?? '',
    defaultCheckOnly,
  );
  if (args.error) {
    return {
      type: 'message',
      messageType: 'error',
      content: args.error,
    };
  }

  context.ui.setPendingItem({
    type: MessageType.INFO,
    text: '正在检查 Strli Agent 更新...',
  });

  let checkResult: StrliUpdateCheckResult;
  try {
    checkResult = await checkStrliUpdate({
      source: args.source,
      baseUrl: args.baseUrl,
      timeoutMs: 10000,
    });
  } catch (error) {
    context.ui.setPendingItem(null);
    return {
      type: 'message',
      messageType: 'error',
      content: `检查更新失败: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (args.checkOnly) {
    context.ui.setPendingItem(null);
    return {
      type: 'message',
      messageType: 'info',
      content: formatCheckDetails(checkResult),
    };
  }

  if (!checkResult.hasUpdate && !args.force) {
    context.ui.setPendingItem(null);
    return {
      type: 'message',
      messageType: 'info',
      content: `当前已是最新版本 (${checkResult.currentVersion})。\n如需强制重装当前发布包，请运行 /update --force。`,
    };
  }

  if (checkResult.installContext.mode !== 'tarball-writable') {
    context.ui.setPendingItem(null);
    const reason = getReadonlyReason(checkResult);
    return {
      type: 'message',
      messageType: 'info',
      content: [
        `发现版本: ${checkResult.currentVersion} → ${checkResult.latestDisplayVersion}`,
        reason,
        `请在终端运行以下命令完成升级:\n  ${checkResult.manualCommand ?? 'install.sh'}`,
      ].join('\n'),
    };
  }

  if (!checkResult.artifact) {
    context.ui.setPendingItem(null);
    return {
      type: 'message',
      messageType: 'error',
      content: `更新源中未找到适用于 ${process.platform}-${process.arch} 的压缩包。`,
    };
  }

  if (!context.overwriteConfirmed) {
    context.ui.setPendingItem(null);
    const sizeText = checkResult.artifact.sizeHuman
      ? ` (${checkResult.artifact.sizeHuman})`
      : '';
    const shaPrefix = checkResult.artifact.sha256
      ? checkResult.artifact.sha256.slice(0, 16)
      : '缺失';

    return {
      type: 'confirm_action',
      prompt: React.createElement(
        Text,
        null,
        '确认在线更新 Strli Agent ',
        React.createElement(
          Text,
          { color: theme.text.accent },
          `${checkResult.currentVersion} → ${checkResult.latestDisplayVersion}`,
        ),
        '？\n安装包: ',
        checkResult.artifact.filename,
        sizeText,
        '\nSHA-256: ',
        shaPrefix,
        '...\n安装目录: ',
        checkResult.installContext.installRoot ?? '',
      ),
      originalInvocation: {
        raw: context.invocation?.raw || '/update',
      },
    };
  }

  context.ui.setPendingItem({
    type: MessageType.INFO,
    text: `正在下载并校验 ${checkResult.artifact.filename}...`,
  });

  try {
    const applied = await applyStrliUpdate(checkResult);
    return {
      type: 'message',
      messageType: 'info',
      content: `已更新 Strli Agent: ${applied.previousVersion} → ${applied.newVersion}\n请重启 strli 使新版本生效。`,
    };
  } catch (error) {
    return {
      type: 'message',
      messageType: 'error',
      content: `在线更新失败: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    context.ui.setPendingItem(null);
  }
}

const checkSubCommand: SlashCommand = {
  name: 'check',
  description: '仅检查是否存在新版本，不下载或安装',
  kind: CommandKind.BUILT_IN,
  autoExecute: true,
  action: (context) => runUpdateCommand(context, true),
};

export const updateCommand: SlashCommand = {
  name: 'update',
  description: '检查并在线更新 Strli Agent',
  kind: CommandKind.BUILT_IN,
  autoExecute: false,
  subCommands: [checkSubCommand],
  action: (context) => runUpdateCommand(context, false),
};
