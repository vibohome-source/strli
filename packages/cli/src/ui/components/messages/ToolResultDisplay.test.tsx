/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderWithProviders } from '../../../test-utils/render.js';
import { waitFor } from '../../../test-utils/async.js';
import { createMockSettings } from '../../../test-utils/settings.js';
import { ToolResultDisplay } from './ToolResultDisplay.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { makeFakeConfig, type AnsiOutput } from '@google/gemini-cli-core';

describe('ToolResultDisplay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses ScrollableList for ANSI output in alternate buffer mode', async () => {
    const content = 'ansi content';
    const ansiResult: AnsiOutput = [
      [
        {
          text: content,
          fg: 'red',
          bg: 'black',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
    ];
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={ansiResult}
        terminalWidth={80}
        maxLines={10}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toContain(content);
    unmount();
  });

  it('uses Scrollable for non-ANSI output in alternate buffer mode', async () => {
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay="**Markdown content**"
        terminalWidth={80}
        maxLines={10}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    // With real components, we check for the content itself
    expect(output).toContain('Markdown content');
    unmount();
  });

  it('passes hasFocus prop to scrollable components', async () => {
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay="Some result"
        terminalWidth={80}
        hasFocus={true}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
      },
    );
    await waitUntilReady();

    expect(lastFrame()).toContain('Some result');
    unmount();
  });

  it('renders string result as markdown by default', async () => {
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay resultDisplay="**Some result**" terminalWidth={80} />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('renders string result as plain text when renderOutputAsMarkdown is false', async () => {
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay="**Some result**"
        terminalWidth={80}
        availableTerminalHeight={20}
        renderOutputAsMarkdown={false}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true },
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('truncates very long string results', { timeout: 20000 }, async () => {
    const longString = 'a'.repeat(1000005);
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={longString}
        terminalWidth={80}
        availableTerminalHeight={20}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true },
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('renders file diff result', async () => {
    const diffResult = {
      fileDiff: 'diff content',
      fileName: 'test.ts',
    };
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={diffResult}
        terminalWidth={80}
        availableTerminalHeight={20}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('renders ANSI output result', async () => {
    const ansiResult: AnsiOutput = [
      [
        {
          text: 'ansi content',
          fg: 'red',
          bg: 'black',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
    ];
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={ansiResult as unknown as AnsiOutput}
        terminalWidth={80}
        availableTerminalHeight={20}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('renders nothing for todos result', async () => {
    const todoResult = {
      todos: [],
    };
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={todoResult}
        terminalWidth={80}
        availableTerminalHeight={20}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame({ allowEmpty: true });

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('does not fall back to plain text if availableHeight is set and not in alternate buffer', async () => {
    // availableHeight calculation: 20 - 1 - 5 = 14 > 3
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay="**Some result**"
        terminalWidth={80}
        availableTerminalHeight={20}
        renderOutputAsMarkdown={true}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true },
      },
    );
    await waitUntilReady();
    const output = lastFrame();
    expect(output).toMatchSnapshot();
    unmount();
  });

  it('keeps markdown if in alternate buffer even with availableHeight', async () => {
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay="**Some result**"
        terminalWidth={80}
        availableTerminalHeight={20}
        renderOutputAsMarkdown={true}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).toMatchSnapshot();
    unmount();
  });

  it('truncates ANSI output when maxLines is provided', async () => {
    const ansiResult: AnsiOutput = [
      [
        {
          text: 'Line 1',
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
      [
        {
          text: 'Line 2',
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
      [
        {
          text: 'Line 3',
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
      [
        {
          text: 'Line 4',
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
      [
        {
          text: 'Line 5',
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ],
    ];
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={ansiResult}
        terminalWidth={80}
        availableTerminalHeight={20}
        maxLines={3}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true },
      },
    );
    await waitUntilReady();
    const output = lastFrame();

    expect(output).not.toContain('Line 1');
    expect(output).not.toContain('Line 2');
    expect(output).not.toContain('Line 3');
    expect(output).toContain('Line 4');
    expect(output).toContain('Line 5');
    expect(output).toContain('hidden');
    expect(output).toMatchSnapshot();
    unmount();
  });

  it('truncates ANSI output when maxLines is provided, even if availableTerminalHeight is undefined', async () => {
    const ansiResult: AnsiOutput = Array.from({ length: 50 }, (_, i) => [
      {
        text: `Line ${i + 1}`,
        fg: '',
        bg: '',
        bold: false,
        italic: false,
        underline: false,
        dim: false,
        inverse: false,
        isUninitialized: false,
      },
    ]);
    const renderResult = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={ansiResult}
        terminalWidth={80}
        maxLines={25}
        availableTerminalHeight={undefined}
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true },
      },
    );
    const { waitUntilReady, unmount } = renderResult;
    await waitUntilReady();

    await expect(renderResult).toMatchSvgSnapshot();
    unmount();
  });

  it('stays scrolled to the bottom when lines are incrementally added', async () => {
    const createAnsiLine = (text: string) => [
      {
        text,
        fg: '',
        bg: '',
        bold: false,
        italic: false,
        underline: false,
        dim: false,
        inverse: false,
        isUninitialized: false,
      },
    ];

    let currentLines: AnsiOutput = [];

    // Start with 3 lines, max lines 5. It should fit without scrolling.
    for (let i = 1; i <= 3; i++) {
      currentLines.push(createAnsiLine(`Line ${i}`));
    }

    const renderResult = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={currentLines}
        terminalWidth={80}
        maxLines={5}
        availableTerminalHeight={5}
        overflowDirection="top"
      />,
      {
        config: makeFakeConfig({ useAlternateBuffer: false }),
        settings: createMockSettings({ ui: { useAlternateBuffer: false } }),
        uiState: { constrainHeight: true, terminalHeight: 10 },
      },
    );

    const { waitUntilReady, rerender, lastFrame, unmount } = renderResult;
    await waitUntilReady();

    // Verify initial render has the first 3 lines
    expect(lastFrame()).toContain('Line 1');
    expect(lastFrame()).toContain('Line 3');

    // Incrementally add lines up to 8. Max lines is 5.
    // So by the end, it should only show lines 4-8.
    for (let i = 4; i <= 8; i++) {
      currentLines = [...currentLines, createAnsiLine(`Line ${i}`)];
      rerender(
        <ToolResultDisplay
          resultDisplay={currentLines}
          terminalWidth={80}
          maxLines={5}
          availableTerminalHeight={5}
          overflowDirection="top"
        />,
      );
      // Wait for the new line to be rendered
      await waitFor(() => {
        expect(lastFrame()).toContain(`Line ${i}`);
      });
    }

    await waitUntilReady();
    const output = lastFrame();

    // The component should have automatically scrolled to the bottom.
    // Lines 1, 2, 3, 4 should be scrolled out of view.
    expect(output).not.toContain('Line 1');
    expect(output).not.toContain('Line 2');
    expect(output).not.toContain('Line 3');
    expect(output).not.toContain('Line 4');
    // Lines 5, 6, 7, 8 should be visible along with the truncation indicator.
    expect(output).toContain('hidden');
    expect(output).toContain('Line 5');
    expect(output).toContain('Line 8');

    expect(output).toMatchSnapshot();

    unmount();
  });

  it('constrains wrapped markdown and code blocks within safeContentWidth in alternate buffer mode', async () => {
    const markdownWithCodeAndLongText = [
      '```ts',
      ...Array.from({ length: 15 }, (_, i) => `const x${i} = ${i};`),
      '//' + 'A'.repeat(90),
      '```',
    ].join('\n');

    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={markdownWithCodeAndLongText}
        terminalWidth={50}
        availableTerminalHeight={14}
        renderOutputAsMarkdown={true}
      />,
      {
        width: 50,
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({
          ui: { useAlternateBuffer: true, showLineNumbers: true },
        }),
        uiState: { constrainHeight: true },
      },
    );
    await waitUntilReady();

    const output = lastFrame();
    const lines = output.split('\n').filter((line) => line.length > 0);
    expect(lines.length).toBeGreaterThan(0);
    // childWidth is 50 - 4 = 46; every rendered line (including scrollbar) must fit within 46 cols
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(46);
    }
    // Wrapped code lines should leave 1 column of buffer for the scrollbar
    const codeLines = lines.filter((line) => line.includes('AAAA'));
    expect(codeLines.length).toBeGreaterThan(0);
    for (const line of codeLines) {
      const withoutScrollbar = line.replace(/[█▀▄\s]+$/, '');
      expect(withoutScrollbar.length).toBeLessThanOrEqual(45);
    }

    unmount();
  });

  it('expands multi-line string output in alternate buffer mode when constrainHeight is false', async () => {
    const lines = Array.from({ length: 30 }, (_, i) => `STR-LINE-${i + 1}`);
    const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
      <ToolResultDisplay
        resultDisplay={lines.join('\n')}
        terminalWidth={80}
        renderOutputAsMarkdown={false}
      />,
      {
        width: 80,
        config: makeFakeConfig({ useAlternateBuffer: true }),
        settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
        uiState: { constrainHeight: false },
      },
    );
    await waitUntilReady();

    const frame = lastFrame();
    expect(frame).toContain('STR-LINE-1');
    expect(frame).toContain('STR-LINE-30');
    expect(frame).not.toContain('已折叠');
    unmount();
  });

  describe('Strli folded output hint', () => {
    beforeEach(() => {
      vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('renders keyboard scroll and expand hint for folded ANSI output in alternate buffer mode', async () => {
      const ansiResult: AnsiOutput = Array.from({ length: 30 }, (_, i) => [
        {
          text: `ANSI-LINE-${i + 1}`,
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ]);

      const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
        <ToolResultDisplay
          resultDisplay={ansiResult}
          terminalWidth={100}
          maxLines={8}
        />,
        {
          width: 100,
          config: makeFakeConfig({ useAlternateBuffer: true }),
          settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
          uiState: { constrainHeight: true },
        },
      );
      await waitUntilReady();

      const frame = lastFrame();
      expect(frame).toContain('共 30 行（已折叠）');
      expect(frame).toContain('Alt+Up/Alt+Down 滑动回显');
      expect(frame).toContain('Ctrl+O 展开全部');
      unmount();
    });

    it('hides folded hint when output is expanded (constrainHeight=false)', async () => {
      const ansiResult: AnsiOutput = Array.from({ length: 12 }, (_, i) => [
        {
          text: `ANSI-LINE-${i + 1}`,
          fg: '',
          bg: '',
          bold: false,
          italic: false,
          underline: false,
          dim: false,
          inverse: false,
          isUninitialized: false,
        },
      ]);

      const { lastFrame, waitUntilReady, unmount } = await renderWithProviders(
        <ToolResultDisplay
          resultDisplay={ansiResult}
          terminalWidth={100}
          maxLines={5}
        />,
        {
          width: 100,
          config: makeFakeConfig({ useAlternateBuffer: true }),
          settings: createMockSettings({ ui: { useAlternateBuffer: true } }),
          uiState: { constrainHeight: false },
        },
      );
      await waitUntilReady();

      const frame = lastFrame();
      expect(frame).not.toContain('已折叠');
      unmount();
    });
  });
});
