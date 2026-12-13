/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  CommandContext,
  SlashCommand,
  SlashCommandActionReturn,
} from './types.js';
import { CommandKind } from './types.js';
import { isStrliDistribution, performInit } from '@google/gemini-cli-core';

const defaultContextFile = isStrliDistribution() ? 'STRLI.md' : 'GEMINI.md';

export const initCommand: SlashCommand = {
  name: 'init',
  description: `Analyzes the project and creates a tailored ${defaultContextFile} file`,
  kind: CommandKind.BUILT_IN,
  autoExecute: true,
  action: async (
    context: CommandContext,
    _args: string,
  ): Promise<SlashCommandActionReturn> => {
    if (!context.services.agentContext?.config) {
      return {
        type: 'message',
        messageType: 'error',
        content: 'Configuration not available.',
      };
    }
    const targetDir = context.services.agentContext.config.getTargetDir();
    const contextFile = isStrliDistribution() ? 'STRLI.md' : 'GEMINI.md';
    const contextFilePath = path.join(targetDir, contextFile);

    const result = performInit(fs.existsSync(contextFilePath));

    if (result.type === 'submit_prompt') {
      // Create an empty context file
      fs.writeFileSync(contextFilePath, '', 'utf8');

      context.ui.addItem(
        {
          type: 'info',
          text: `Empty ${contextFile} created. Now analyzing the project to populate it.`,
        },
        Date.now(),
      );
    }

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion
    return result as SlashCommandActionReturn;
  },
};
