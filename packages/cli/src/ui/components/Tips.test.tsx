/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { render } from '../../test-utils/render.js';
import { Tips } from './Tips.js';
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Config } from '@google/gemini-cli-core';

describe('Tips', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { fileCount: 0, description: 'renders all tips including GEMINI.md tip' },
    { fileCount: 5, description: 'renders fewer tips when GEMINI.md exists' },
  ])('$description', async ({ fileCount }) => {
    const config = {
      getGeminiMdFileCount: vi.fn().mockReturnValue(fileCount),
    } as unknown as Config;

    const { lastFrame, unmount } = await render(<Tips config={config} />);
    expect(lastFrame()).toMatchSnapshot();
    unmount();
  });

  it('renders STRLI.md instead of GEMINI.md in strli distribution', async () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    const config = {
      getGeminiMdFileCount: vi.fn().mockReturnValue(0),
    } as unknown as Config;

    const { lastFrame, unmount } = await render(<Tips config={config} />);
    const frame = lastFrame() ?? '';
    expect(frame).toContain('STRLI.md');
    expect(frame).not.toContain('GEMINI.md');
    unmount();
  });
});
