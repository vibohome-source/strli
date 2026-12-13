/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../semantic-colors.js';
import { type SlashCommand, CommandKind } from '../commands/types.js';
import { sanitizeForDisplay } from '../utils/textUtils.js';
import { formatCommand } from '../key/keybindingUtils.js';
import { Command } from '../key/keyBindings.js';
import { useKeyBindingConfig } from '../hooks/useKeyMatchers.js';

interface Help {
  commands: readonly SlashCommand[];
}

export const Help: React.FC<Help> = ({ commands }) => {
  const keyBindingConfig = useKeyBindingConfig();
  return (
    <Box
      flexDirection="column"
      marginBottom={1}
      borderColor={theme.border.default}
      borderStyle="round"
      padding={1}
    >
      {/* Basics */}
      <Text bold color={theme.text.primary}>
        Basics:
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          Add context
        </Text>
        : Use{' '}
        <Text bold color={theme.text.accent}>
          @
        </Text>{' '}
        to specify files for context (e.g.,{' '}
        <Text bold color={theme.text.accent}>
          @src/myFile.ts
        </Text>
        ) to target specific files or folders.
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          Shell mode
        </Text>
        : Execute shell commands via{' '}
        <Text bold color={theme.text.accent}>
          !
        </Text>{' '}
        (e.g.,{' '}
        <Text bold color={theme.text.accent}>
          !npm run start
        </Text>
        ) or use natural language (e.g.{' '}
        <Text bold color={theme.text.accent}>
          start server
        </Text>
        ).
      </Text>

      <Box height={1} />

      {/* Commands */}
      <Text bold color={theme.text.primary}>
        Commands:
      </Text>
      {commands
        .filter((command) => command.description && !command.hidden)
        .map((command: SlashCommand) => (
          <Box key={command.name} flexDirection="column">
            <Text color={theme.text.primary}>
              <Text bold color={theme.text.accent}>
                {' '}
                /{command.name}
              </Text>
              {command.kind === CommandKind.MCP_PROMPT && (
                <Text color={theme.text.secondary}> [MCP]</Text>
              )}
              {command.description &&
                ' - ' + sanitizeForDisplay(command.description, 100)}
            </Text>
            {command.subCommands &&
              command.subCommands
                .filter((subCommand) => !subCommand.hidden)
                .map((subCommand) => (
                  <Text key={subCommand.name} color={theme.text.primary}>
                    <Text bold color={theme.text.accent}>
                      {'   '}
                      {subCommand.name}
                    </Text>
                    {subCommand.description &&
                      ' - ' + sanitizeForDisplay(subCommand.description, 100)}
                  </Text>
                ))}
          </Box>
        ))}
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {' '}
          !{' '}
        </Text>
        - shell command
      </Text>
      <Text color={theme.text.primary}>
        <Text color={theme.text.secondary}>[MCP]</Text> - Model Context Protocol
        command (from external servers)
      </Text>

      <Box height={1} />

      {/* Shortcuts */}
      <Text bold color={theme.text.primary}>
        Keyboard Shortcuts:
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.MOVE_WORD_LEFT, keyBindingConfig)}/
          {formatCommand(Command.MOVE_WORD_RIGHT, keyBindingConfig)}
        </Text>{' '}
        - Jump through words in the input
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.QUIT, keyBindingConfig)}
        </Text>{' '}
        - Quit application
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.NEWLINE, keyBindingConfig)}
        </Text>{' '}
        - New line
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.CLEAR_SCREEN, keyBindingConfig)}
        </Text>{' '}
        - Clear the screen
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.TOGGLE_COPY_MODE, keyBindingConfig)}
        </Text>{' '}
        - Enter selection mode to copy text
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.OPEN_EXTERNAL_EDITOR, keyBindingConfig)}
        </Text>{' '}
        - Open input in external editor
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.TOGGLE_YOLO, keyBindingConfig)}
        </Text>{' '}
        - Toggle YOLO mode
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.TOGGLE_YOLO_PRO, keyBindingConfig)}
        </Text>{' '}
        - Toggle YOLO Pro mode
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.SUBMIT, keyBindingConfig)}
        </Text>{' '}
        - Send message
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.ESCAPE, keyBindingConfig)}
        </Text>{' '}
        - Cancel operation / Clear input (double press)
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.PAGE_UP, keyBindingConfig)}/
          {formatCommand(Command.PAGE_DOWN, keyBindingConfig)}
        </Text>{' '}
        - Scroll page up/down
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.CYCLE_APPROVAL_MODE, keyBindingConfig)}
        </Text>{' '}
        - Toggle auto-accepting edits
      </Text>
      <Text color={theme.text.primary}>
        <Text bold color={theme.text.accent}>
          {formatCommand(Command.HISTORY_UP, keyBindingConfig)}/
          {formatCommand(Command.HISTORY_DOWN, keyBindingConfig)}
        </Text>{' '}
        - Cycle through your prompt history
      </Text>
      <Box height={1} />
      <Text color={theme.text.primary}>
        按{' '}
        <Text bold color={theme.text.accent}>
          ?
        </Text>{' '}
        或执行{' '}
        <Text bold color={theme.text.accent}>
          /shortcuts
        </Text>{' '}
        查看完整快捷键，执行{' '}
        <Text bold color={theme.text.accent}>
          /keys
        </Text>{' '}
        自定义快捷键
      </Text>
    </Box>
  );
};
