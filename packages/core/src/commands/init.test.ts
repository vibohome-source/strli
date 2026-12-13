/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, expect, describe, it, vi } from 'vitest';
import { performInit } from './init.js';

describe('performInit', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns info if GEMINI.md already exists', () => {
    const result = performInit(true);

    expect(result.type).toBe('message');
    if (result.type === 'message') {
      expect(result.messageType).toBe('info');
      expect(result.content).toContain('already exists');
    }
  });

  it('returns submit_prompt if GEMINI.md does not exist', () => {
    const result = performInit(false);
    expect(result.type).toBe('submit_prompt');

    if (result.type === 'submit_prompt') {
      expect(result.content).toContain('You are an AI agent');
    }
  });

  it('uses Strli Agent and STRLI.md in strli distribution', () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    const existsResult = performInit(true);
    expect(existsResult.type).toBe('message');
    if (existsResult.type === 'message') {
      expect(existsResult.content).toContain('STRLI.md');
    }

    const promptResult = performInit(false);
    expect(promptResult.type).toBe('submit_prompt');
    if (promptResult.type === 'submit_prompt') {
      expect(typeof promptResult.content).toBe('string');
      expect(promptResult.content).toContain('You are Strli Agent');
      expect(promptResult.content).toContain('STRLI.md');
      expect(String(promptResult.content).toLowerCase()).not.toContain(
        'gemini',
      );
    }
  });
});
