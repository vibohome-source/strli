/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getActiveTitleIcon,
  getAppName,
  getCliCommand,
  getContextFileName,
  getMessagePrefix,
  STRLI_ICON,
} from './strliBranding.js';
import {
  strliCompactWordmark,
  strliLongAsciiLogo,
  strliShortAsciiLogo,
  strliTinyAsciiLogo,
} from '../components/AsciiArt.js';

describe('strliBranding', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('always returns Strli branding even when STRLI_AGENT_DISTRIBUTION is unset', () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '');
    expect(getAppName()).toBe('Strli Agent');
    expect(getCliCommand()).toBe('strli');
    expect(getContextFileName()).toBe('STRLI.md');
    expect(getMessagePrefix()).toBe('◈ ');
    expect(getActiveTitleIcon()).toBe('◈');
  });

  it('returns Strli branding when STRLI_AGENT_DISTRIBUTION=1', () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    expect(getAppName()).toBe('Strli Agent');
    expect(getCliCommand()).toBe('strli');
    expect(getContextFileName()).toBe('STRLI.md');
    expect(getMessagePrefix()).toBe('◈ ');
    expect(getActiveTitleIcon()).toBe('◈');
  });

  it('provides clean Strli ASCII logos without Gemini branding', () => {
    for (const art of [
      STRLI_ICON,
      strliCompactWordmark,
      strliLongAsciiLogo,
      strliShortAsciiLogo,
      strliTinyAsciiLogo,
    ]) {
      expect(art.toLowerCase()).not.toContain('gemini');
    }
    expect(STRLI_ICON).toContain('▗█████▀');
    expect(strliCompactWordmark).toContain('▀███▀');
  });
});
