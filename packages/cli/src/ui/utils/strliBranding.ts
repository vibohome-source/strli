/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import process from 'node:process';
import { isStrliDistribution } from '@google/gemini-cli-core';

export const STRLI_GRADIENT_COLORS = ['#19D3C5', '#38BDF8', '#0EA5E9'] as const;

export const STRLI_ICON = `▗█████▀
▐█▙▄▄▖ 
 ▝▀▀▜█▌
▄█████▘`;

export function getAppName(): string {
  return isStrliDistribution()
    ? process.env['STRLI_AGENT_APP_NAME'] || 'Strli Agent'
    : 'Gemini CLI';
}

export function getCliCommand(): string {
  return isStrliDistribution()
    ? process.env['STRLI_AGENT_COMMAND'] || 'strli'
    : 'gemini';
}

export function getContextFileName(): string {
  return isStrliDistribution() ? 'STRLI.md' : 'GEMINI.md';
}

export function getMessagePrefix(): string {
  return isStrliDistribution() ? '◈ ' : '✦ ';
}

export function getActiveTitleIcon(): string {
  return isStrliDistribution() ? '◈' : '✦';
}
