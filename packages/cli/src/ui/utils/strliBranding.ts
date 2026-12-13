/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import process from 'node:process';

export const STRLI_GRADIENT_COLORS = ['#19D3C5', '#38BDF8', '#0EA5E9'] as const;

export const STRLI_ICON = `▗█████▀
▐█▙▄▄▖ 
 ▝▀▀▜█▌
▄█████▘`;

export function getAppName(): string {
  return process.env['STRLI_AGENT_APP_NAME'] || 'Strli Agent';
}

export function getCliCommand(): string {
  return process.env['STRLI_AGENT_COMMAND'] || 'strli';
}

export function getContextFileName(): string {
  return 'STRLI.md';
}

export function getMessagePrefix(): string {
  return '◈ ';
}

export function getActiveTitleIcon(): string {
  return '◈';
}
