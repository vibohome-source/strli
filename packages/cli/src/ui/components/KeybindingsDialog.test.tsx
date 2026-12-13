/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Storage } from '@google/gemini-cli-core';
import {
  renderWithProviders,
  type RenderWithProvidersInstance,
} from '../../test-utils/render.js';
import { waitFor } from '../../test-utils/async.js';
import {
  Command,
  KeyBinding,
  getEffectiveDefaultKeyBindingConfig,
  type KeyBindingConfig,
} from '../key/keyBindings.js';
import { createKeyMatchers } from '../key/keyMatchers.js';
import { KeyMatchersProvider } from '../hooks/useKeyMatchers.js';
import { KeybindingsDialog } from './KeybindingsDialog.js';

describe('KeybindingsDialog', () => {
  let tempDir: string;
  let keybindingsPath: string;
  let activeConfig: KeyBindingConfig;

  beforeEach(async () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'strli-keys-dialog-'));
    keybindingsPath = path.join(tempDir, 'keybindings.json');
    vi.spyOn(Storage, 'getUserKeybindingsPath').mockReturnValue(
      keybindingsPath,
    );
    activeConfig = getEffectiveDefaultKeyBindingConfig();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  async function openDialog() {
    const onClose = vi.fn();
    let currentView: RenderWithProvidersInstance | undefined;
    const reloadKeybindings = vi.fn(async () => {
      const { loadKeyMatchers } = await import('../key/keyMatchers.js');
      const loaded = await loadKeyMatchers();
      activeConfig = loaded.config;
      currentView?.rerender(
        <KeyMatchersProvider
          value={loaded.matchers}
          config={loaded.config}
          reloadKeybindings={reloadKeybindings}
        >
          <KeybindingsDialog onClose={onClose} />
        </KeyMatchersProvider>,
      );
      return loaded.errors;
    });

    await act(async () => {
      currentView = await renderWithProviders(
        <KeyMatchersProvider
          value={createKeyMatchers(activeConfig)}
          config={activeConfig}
          reloadKeybindings={reloadKeybindings}
        >
          <KeybindingsDialog onClose={onClose} />
        </KeyMatchersProvider>,
        {
          width: 100,
          uiState: {
            terminalHeight: 36,
            terminalWidth: 100,
            mainAreaWidth: 100,
          },
        },
      );
    });
    if (!currentView) throw new Error('KeybindingsDialog failed to render');
    await currentView.waitUntilReady();
    return { view: currentView, onClose, reloadKeybindings };
  }

  it('shows featured Plan cycle binding and records a new key (F2) with hot-reload', async () => {
    const { view, reloadKeybindings } = await openDialog();
    try {
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换审批 / Plan 模式 [Tab / Shift+Tab]'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('请直接按下新的快捷键'),
      );
      await act(async () => {
        view.stdin.write('\x1bOQ');
      });
      await waitFor(() => expect(reloadKeybindings).toHaveBeenCalled());
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换审批 / Plan 模式 [F2]'),
      );
      expect(view.lastFrame()).toContain('已自定义');
      expect(activeConfig.get(Command.CYCLE_APPROVAL_MODE)).toEqual([
        new KeyBinding('f2'),
      ]);
    } finally {
      view.unmount();
    }
  }, 15000);

  it('warns on conflicting shortcut and saves when confirmed with Enter', async () => {
    const { view, reloadKeybindings } = await openDialog();
    try {
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换审批 / Plan 模式'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('请直接按下新的快捷键'),
      );
      // Ctrl+Y conflicts with TOGGLE_YOLO
      await act(async () => {
        view.stdin.write('\x19');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换 YOLO 自动批准模式'),
      );
      expect(reloadKeybindings).not.toHaveBeenCalled();
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() => expect(reloadKeybindings).toHaveBeenCalled());
      expect(activeConfig.get(Command.CYCLE_APPROVAL_MODE)).toEqual([
        new KeyBinding('ctrl+y'),
      ]);
    } finally {
      view.unmount();
    }
  }, 15000);

  it('supports Ctrl+T manual text input (for SSH) and Ctrl+R single command reset', async () => {
    const { view, reloadKeybindings } = await openDialog();
    try {
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换审批 / Plan 模式'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('Ctrl+T 切换手动文本输入'),
      );
      await act(async () => {
        view.stdin.write('\x14');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('手动输入快捷键'),
      );
      await act(async () => {
        for (let i = 0; i < 20; i += 1) {
          view.stdin.write('\x7f');
        }
        view.stdin.write('f3');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('f3'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() => expect(reloadKeybindings).toHaveBeenCalled());
      await waitFor(() =>
        expect(view.lastFrame()).toContain('切换审批 / Plan 模式 [F3]'),
      );

      // Re-open first item and press Ctrl+R to reset to default
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('Ctrl+R 恢复此项默认'),
      );
      await act(async () => {
        view.stdin.write('\x12');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain(
          '切换审批 / Plan 模式 [Tab / Shift+Tab]',
        ),
      );
      expect(view.lastFrame()).not.toContain('已自定义');
    } finally {
      view.unmount();
    }
  }, 15000);
});
