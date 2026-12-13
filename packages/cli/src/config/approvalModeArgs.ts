/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import yargs from 'yargs/yargs';

export const approvalModeOption = {
  type: 'string' as const,
  nargs: 1,
  choices: ['default', 'auto_edit', 'yolo', 'plan', 'yolo_pro', 'yolopro'],
  coerce: (value: string | string[]): string | undefined =>
    Array.isArray(value) ? value.at(-1) : value,
};

const PROMPT_FLAGS = new Set([
  '-p',
  '--prompt',
  '-i',
  '--prompt-interactive',
  '--query',
]);

/**
 * Checks if yolo_pro mode was requested via command line arguments.
 * This is a best-effort check used before settings are fully parsed, so it
 * deliberately ignores anything after `--` and skips prompt values.
 */
export function isYoloProRequested(argv: readonly string[]): boolean {
  if (!argv.some((arg) => arg.includes('yolopro') || arg.includes('yolo_pro')))
    return false;
  const options: string[] = [];
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') break;
    if (PROMPT_FLAGS.has(arg)) {
      options.push(arg, '');
      i++;
    } else {
      options.push(arg);
    }
  }
  try {
    const args = yargs(options)
      .help(false)
      .version(false)
      .exitProcess(false)
      .fail((message) => {
        throw new Error(message);
      })
      .option('approval-mode', approvalModeOption)
      .option('yolopro', { type: 'boolean' })
      .option('yolo', { alias: 'y', type: 'boolean' })
      .parseSync();
    if (args.yolo || (args.yolopro && args['approval-mode'])) return false;
    return (
      args.yolopro === true ||
      args['approval-mode'] === 'yolo_pro' ||
      args['approval-mode'] === 'yolopro'
    );
  } catch {
    // An invalid startup request cannot establish workspace trust.
    return false;
  }
}
