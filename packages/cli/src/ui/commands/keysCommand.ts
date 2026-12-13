/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CommandKind,
  type OpenDialogActionReturn,
  type SlashCommand,
} from './types.js';

export const keysCommand: SlashCommand = {
  name: 'keys',
  altNames: ['keybindings'],
  description: '自定义快捷键绑定（如切换 Plan 模式）',
  kind: CommandKind.BUILT_IN,
  autoExecute: true,
  action: (): OpenDialogActionReturn => ({
    type: 'dialog',
    dialog: 'keybindings',
  }),
};
