/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderWithProviders } from '../../test-utils/render.js';
import { ContextUsageDisplay } from './ContextUsageDisplay.js';
import { describe, it, expect, vi, afterEach } from 'vitest';

const { mocks } = vi.hoisted(() => ({
  mocks: {
    limit: 10000,
  },
}));

vi.mock('@google/gemini-cli-core', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@google/gemini-cli-core')>();
  return {
    ...actual,
    tokenLimit: () => mocks.limit,
  };
});

describe('ContextUsageDisplay', () => {
  afterEach(() => {
    mocks.limit = 10000;
    vi.unstubAllEnvs();
  });
  it('renders correct percentage used', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <ContextUsageDisplay
        promptTokenCount={5000}
        model="gemini-pro"
        terminalWidth={120}
      />,
    );
    const output = lastFrame();
    expect(output).toContain('50% used');
    unmount();
  });

  it('renders correctly when usage is 0%', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <ContextUsageDisplay
        promptTokenCount={0}
        model="gemini-pro"
        terminalWidth={120}
      />,
    );
    const output = lastFrame();
    expect(output).toContain('0% used');
    unmount();
  });

  it('renders abbreviated label when terminal width is small', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <ContextUsageDisplay
        promptTokenCount={2000}
        model="gemini-pro"
        terminalWidth={80}
      />,
      { width: 80 },
    );
    const output = lastFrame();
    expect(output).toContain('20%');
    expect(output).not.toContain('context used');
    unmount();
  });

  it('renders 80% correctly', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <ContextUsageDisplay
        promptTokenCount={8000}
        model="gemini-pro"
        terminalWidth={120}
      />,
    );
    const output = lastFrame();
    expect(output).toContain('80% used');
    unmount();
  });

  it('renders 100% when full', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <ContextUsageDisplay
        promptTokenCount={10000}
        model="gemini-pro"
        terminalWidth={120}
      />,
    );
    const output = lastFrame();
    expect(output).toContain('100% used');
    unmount();
  });

  describe('strli distribution format', () => {
    it.each([
      { used: 0, limit: 131072, expected: '0/131k (0%)' },
      { used: 27778, limit: 131072, expected: '27.8k/131k (21%)' },
      { used: 65536, limit: 131072, expected: '65.5k/131k (50%)' },
      { used: 150000, limit: 1048576, expected: '150k/1.05M (14%)' },
    ])(
      'renders $used/$limit as "$expected"',
      async ({ used, limit, expected }) => {
        vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
        mocks.limit = limit;
        const { lastFrame, unmount } = await renderWithProviders(
          <ContextUsageDisplay
            promptTokenCount={used}
            model="qwen4-35b-a3b"
            terminalWidth={120}
          />,
        );
        expect(lastFrame()).toContain(expected);
        unmount();
      },
    );

    it('falls back to compact percentage when compact is true', async () => {
      vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
      mocks.limit = 131072;
      const { lastFrame, unmount } = await renderWithProviders(
        <ContextUsageDisplay
          promptTokenCount={27778}
          model="qwen4-35b-a3b"
          terminalWidth={120}
          compact={true}
        />,
      );
      const output = lastFrame() ?? '';
      expect(output).toContain('21%');
      expect(output).not.toContain('27.8k/131k');
      unmount();
    });
  });
});
