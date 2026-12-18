/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeFakeConfig,
  loadStrliProviderConfig,
  saveStrliProviderConfig,
  STRLI_NVIDIA_BASE_URL,
} from '@google/gemini-cli-core';
import {
  renderWithProviders,
  type RenderWithProvidersInstance,
} from '../../test-utils/render.js';
import { waitFor } from '../../test-utils/async.js';
import { createMockSettings } from '../../test-utils/settings.js';
import { AuthState } from '../types.js';
import { StrliModelConfigDialog } from './StrliModelConfigDialog.js';

describe('Strli live model selection', () => {
  let directory: string;
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'strli-model-dialog-'));
    vi.stubEnv('STRLI_CONFIG_DIR', directory);
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    vi.stubEnv('NVIDIA_API_KEY', '');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [{ id: 'alpha-coder' }, { id: 'beta-coder' }],
            }),
            { headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
  });
  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function open(setAuthState: (state: AuthState) => void = vi.fn()) {
    const config = makeFakeConfig();
    const settings = createMockSettings();
    let view: RenderWithProvidersInstance | undefined;
    await act(async () => {
      view = await renderWithProviders(
        <StrliModelConfigDialog
          config={config}
          settings={settings}
          setAuthState={setAuthState}
          onAuthError={vi.fn()}
        />,
        {
          config,
          settings,
          width: 100,
          uiState: {
            terminalHeight: 40,
            terminalWidth: 100,
            mainAreaWidth: 100,
          },
        },
      );
    });
    if (!view) throw new Error('Dialog failed to render');
    await view.waitUntilReady();
    return view;
  }

  it('saves immediately without prompting for API Key on local provider catalog', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'alpha-coder',
      apiKey: '',
      contextWindow: 65536,
      timeoutSeconds: 60,
    });
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('beta-coder'));
      expect(view.lastFrame()).toContain('密钥：免密钥（本地）');
      await act(async () => {
        view.stdin.write('\x1b[B');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('● beta-coder'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.model).toBe('beta-coder'),
      );
      expect(view.lastFrame()).not.toContain('上下文窗口 · tokens');
      expect(view.lastFrame()).not.toContain('API Key（');
      expect(loadStrliProviderConfig()?.apiKey).toBe('');
    } finally {
      view.unmount();
    }
  });

  it('saves immediately without prompting for API Key when NVIDIA key is already configured', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: 'alpha-coder',
      apiKey: 'existing-nvidia-key',
      contextWindow: 131072,
      timeoutSeconds: 60,
    });
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('beta-coder'));
      expect(view.lastFrame()).toContain('密钥：已配置');
      await act(async () => {
        view.stdin.write('\x1b[B');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('● beta-coder'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.model).toBe('beta-coder'),
      );
      expect(loadStrliProviderConfig()?.apiKey).toBe('existing-nvidia-key');
      expect(view.lastFrame()).not.toContain('existing-nvidia-key');
    } finally {
      view.unmount();
    }
  });

  it('filters the live catalog with typed text and saves the matching result directly', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: 'alpha-coder',
      apiKey: 'existing-nvidia-key',
      contextWindow: 131072,
      timeoutSeconds: 60,
    });
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('alpha-coder'));
      await act(async () => {
        view.stdin.write('beta');
      });
      await waitFor(() =>
        expect(view.lastFrame()).not.toContain('alpha-coder'),
      );
      expect(view.lastFrame()).toContain('beta-coder');
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.model).toBe('beta-coder'),
      );
      expect(loadStrliProviderConfig()?.apiKey).toBe('existing-nvidia-key');
    } finally {
      view.unmount();
    }
  });

  it('requires API Key for unconfigured NVIDIA cloud and blocks empty submit', async () => {
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('beta-coder'));
      expect(view.lastFrame()).toContain('密钥：未配置（云端必填）');
      await act(async () => {
        view.stdin.write('\x1b[B');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('● beta-coder'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('API Key（必填 · NVIDIA Build）'),
      );
      expect(view.lastFrame()).toContain('目标模型：beta-coder');
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('必须填写 API Key'),
      );
      expect(loadStrliProviderConfig(false)).toBeUndefined();
      await act(async () => {
        view.stdin.write('nvapi-test-fixture-key');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('*'.repeat(22)));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.model).toBe('beta-coder'),
      );
      expect(loadStrliProviderConfig()?.apiKey).toBe('nvapi-test-fixture-key');
    } finally {
      view.unmount();
    }
  }, 15000);

  it('warns on first empty API Key for custom HTTPS endpoint and saves on second confirm', async () => {
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('alpha-coder'));
      await act(async () => {
        view.stdin.write('\x1b');
        await view.waitUntilReady();
      });
      await waitFor(() => expect(view.lastFrame()).toContain('选择模型服务'));
      await act(async () => {
        view.stdin.write('\x1b[B\x1b[B');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('输入本地或自定义服务地址'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('Base URL'));
      await act(async () => {
        for (let index = 0; index < 40; index += 1) {
          view.stdin.write('\x7f');
        }
        view.stdin.write('https://example.invalid/v1');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('https://example.invalid/v1'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('alpha-coder'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('API Key（云端服务通常必填）'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('再次按 Enter 确认无密钥保存'),
      );
      expect(loadStrliProviderConfig(false)).toBeUndefined();
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.baseUrl).toBe(
          'https://example.invalid/v1',
        ),
      );
      expect(loadStrliProviderConfig()?.model).toBe('alpha-coder');
      expect(loadStrliProviderConfig()?.apiKey).toBe('');
    } finally {
      view.unmount();
    }
  }, 15000);

  it('blocks empty submit on catalogKey when cloud provider has no API Key yet', async () => {
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('alpha-coder'));
      await act(async () => {
        view.stdin.write('zzz');
      });
      await waitFor(() =>
        expect(view.lastFrame()).not.toContain('alpha-coder'),
      );
      await act(async () => {
        view.stdin.write('\x1b[B\x1b[B\x1b[B\x1b[B\x1b[B');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('● 设置此服务的 API Key'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('此服务的 API Key（云端服务必填）'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('云端服务尚未配置 API Key'),
      );
    } finally {
      view.unmount();
    }
  });

  it('restores the selected NVIDIA service key without sending it to the local list', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: 'cloud-coder',
      apiKey: 'private-cloud-fixture-key',
      contextWindow: 131072,
      timeoutSeconds: 30,
    });
    saveStrliProviderConfig({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'alpha-coder',
      apiKey: '',
      contextWindow: 131072,
      timeoutSeconds: 30,
    });
    const view = await open();
    try {
      await waitFor(() => expect(view.lastFrame()).toContain('alpha-coder'));
      expect(vi.mocked(fetch).mock.calls[0]?.[1]?.headers).toEqual({});
      await act(async () => {
        view.stdin.write('\x1b');
        await view.waitUntilReady();
      });
      await waitFor(() => expect(view.lastFrame()).toContain('选择模型服务'));
      expect(view.lastFrame()).toContain('NVIDIA Build（默认）');
      expect(view.lastFrame()).toContain('本地模型（备用）');
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(vi.mocked(fetch)).toHaveBeenCalledWith(
          STRLI_NVIDIA_BASE_URL + '/models',
          expect.objectContaining({
            headers: { Authorization: 'Bearer private-cloud-fixture-key' },
          }),
        ),
      );
      expect(view.lastFrame()).not.toContain('private-cloud-fixture-key');
    } finally {
      view.unmount();
    }
  });

  it('updates timeoutSeconds immediately on configured local provider', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'alpha-coder',
      apiKey: '',
      contextWindow: 65536,
      timeoutSeconds: 60,
    });
    const setAuthState = vi.fn();
    const view = await open(setAuthState);
    try {
      await waitFor(() =>
        expect(view.lastFrame()).toContain('修改请求超时（当前 60 秒）'),
      );
      await act(async () => {
        view.stdin.write('zzz');
      });
      await waitFor(() =>
        expect(view.lastFrame()).not.toContain('alpha-coder'),
      );
      await act(async () => {
        view.stdin.write('\x1b[B\x1b[B\x1b[B\x1b[B');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('● 修改请求超时（当前 60 秒）'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('请求超时 · 秒（1 - 3600）'),
      );
      await act(async () => {
        for (let index = 0; index < 10; index += 1) {
          view.stdin.write('\x7f');
        }
        view.stdin.write('720');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('720'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(loadStrliProviderConfig(false)?.timeoutSeconds).toBe(720),
      );
      expect(loadStrliProviderConfig(false)).toMatchObject({
        baseUrl: 'http://127.0.0.1:8080/v1',
        model: 'alpha-coder',
        contextWindow: 65536,
        timeoutSeconds: 720,
      });
      expect(setAuthState).toHaveBeenCalledWith(AuthState.Unauthenticated);
    } finally {
      view.unmount();
    }
  });

  it('rejects out-of-range timeoutSeconds and preserves saved value', async () => {
    saveStrliProviderConfig({
      version: 1,
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'alpha-coder',
      apiKey: '',
      contextWindow: 65536,
      timeoutSeconds: 60,
    });
    const view = await open();
    try {
      await waitFor(() =>
        expect(view.lastFrame()).toContain('修改请求超时（当前 60 秒）'),
      );
      await act(async () => {
        view.stdin.write('zzz');
      });
      await waitFor(() =>
        expect(view.lastFrame()).not.toContain('alpha-coder'),
      );
      await act(async () => {
        view.stdin.write('\x1b[B\x1b[B\x1b[B\x1b[B');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('● 修改请求超时（当前 60 秒）'),
      );
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain('请求超时 · 秒（1 - 3600）'),
      );
      await act(async () => {
        for (let index = 0; index < 10; index += 1) {
          view.stdin.write('\x7f');
        }
        view.stdin.write('9999');
      });
      await waitFor(() => expect(view.lastFrame()).toContain('9999'));
      await act(async () => {
        view.stdin.write('\r');
      });
      await waitFor(() =>
        expect(view.lastFrame()).toContain(
          '请求超时必须是 1 到 3600 秒之间的整数。',
        ),
      );
      expect(loadStrliProviderConfig(false)?.timeoutSeconds).toBe(60);
    } finally {
      view.unmount();
    }
  });
});
