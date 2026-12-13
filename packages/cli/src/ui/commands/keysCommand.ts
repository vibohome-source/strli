/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { isStrliDistribution } from '@google/gemini-cli-core';
import {
  CommandKind,
  type OpenDialogActionReturn,
  type SlashCommand,
} from './types.js';

export const keysCommand: SlashCommand = {
  name: 'keys',
  altNames: ['keybindings'],
  description: isStrliDistribution()
    ? '自定义快捷键绑定（如切换 Plan 模式）'
    : 'Customize keyboard shortcuts',
  kind: CommandKind.BUILT_IN,
  autoExecute: true,
  action: (): OpenDialogActionReturn => ({
    type: 'dialog',
    dialog: 'keybindings',
  }),
};
