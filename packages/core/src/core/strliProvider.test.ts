/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearStrliProviderConfig,
  describeStrliProviderConfig,
  getStrliProviderPath,
  loadStrliProviderConfig,
  normalizeStrliBaseUrl,
  saveStrliProviderConfig,
  validateStrliProviderConfig,
  getStrliProviderPreset,
  loadStrliFallbackProviderConfig,
  loadStrliProviderConfigForEndpoint,
  STRLI_LOCAL_BASE_URL,
  STRLI_NVIDIA_BASE_URL,
  STRLI_NVIDIA_DEFAULT_MODEL,
  STRLI_PROVIDER_DEFAULTS,
} from './strliProvider.js';
import {
  getAuthTypeFromEnv,
  AuthType,
  createContentGeneratorConfig,
} from './contentGenerator.js';
import { getStrliLocalCandidateBaseUrls } from './strliLocalDiscovery.js';
import { tokenLimit, outputTokenLimit } from './tokenLimits.js';
import { makeFakeConfig } from '../test-utils/config.js';
import { migrateLegacyGeminiDirIfNeeded, Storage } from '../config/storage.js';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, cpSync: vi.fn(actual.cpSync) };
});

describe('Strli model provider configuration', () => {
  let directory: string;
  const input = {
    baseUrl: 'https://provider.example/v1/',
    model: 'model-one',
    apiKey: 'private-test-key',
    contextWindow: 65536,
  };
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'strli-provider-test-'));
    vi.stubEnv('STRLI_CONFIG_DIR', path.join(directory, 'config'));
    vi.stubEnv('NVIDIA_API_KEY', '');
  });
  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it.each([
    ['https://provider.example', 'https://provider.example/v1'],
    [
      'https://provider.example/api/v1/chat/completions/',
      'https://provider.example/api/v1',
    ],
    ['http://127.0.0.1:1234/v1/', 'http://127.0.0.1:1234/v1'],
    ['http://[::1]:1234/', 'http://[::1]:1234/v1'],
  ])('normalizes %s', (value, expected) => {
    expect(normalizeStrliBaseUrl(value)).toBe(expected);
  });
  it.each([
    'http://remote.example/v1',
    'https://user:secret@provider.example',
    'https://provider.example?key=secret',
    'file:///tmp/provider',
  ])('rejects unsafe endpoint %s without echoing it', (value) => {
    expect(() => normalizeStrliBaseUrl(value)).toThrow();
    try {
      normalizeStrliBaseUrl(value);
    } catch (error) {
      expect(String(error)).not.toContain('secret');
    }
  });
  it('atomically persists private configuration and hides the key in metadata', () => {
    const saved = saveStrliProviderConfig(input);
    const filename = getStrliProviderPath();
    expect(fs.statSync(filename).mode & 0o777).toBe(0o600);
    expect(fs.statSync(path.dirname(filename)).mode & 0o777).toBe(0o700);
    expect(loadStrliProviderConfig()).toEqual(saved);
    expect(JSON.stringify(describeStrliProviderConfig(saved))).not.toContain(
      input.apiKey,
    );
    expect(describeStrliProviderConfig(saved).apiKeyConfigured).toBe(true);
    expect(fs.readdirSync(path.dirname(filename))).toEqual(['model.json']);
    clearStrliProviderConfig();
    expect(loadStrliProviderConfig(false)).toBeUndefined();
    expect(() => loadStrliProviderConfig()).toThrow('尚未配置模型');
  });

  it('keeps the knowledge base endpoint out of default chat discovery', () => {
    vi.stubEnv('STRLI_LOCAL_BASE_URL', '');
    expect(getStrliLocalCandidateBaseUrls()).not.toContain(
      'http://127.0.0.1:11434/v1',
    );
  });

  it('defaults to NVIDIA Build and keeps local preset without inventing a model', () => {
    expect(STRLI_PROVIDER_DEFAULTS.baseUrl).toBe(STRLI_NVIDIA_BASE_URL);
    expect(getStrliProviderPreset('local')).toMatchObject({
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: '',
      apiKey: '',
    });
    expect(getStrliProviderPreset('nvidia')).toMatchObject({
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: STRLI_NVIDIA_DEFAULT_MODEL,
      apiKey: '',
    });
  });

  it('uses NVIDIA_API_KEY env var only for NVIDIA endpoint and keeps metadata redacted', () => {
    vi.stubEnv('NVIDIA_API_KEY', 'nvapi-env-fixture-secret');
    expect(getStrliProviderPreset('nvidia').apiKey).toBe(
      'nvapi-env-fixture-secret',
    );
    expect(getStrliProviderPreset('local').apiKey).toBe('');

    saveStrliProviderConfig({
      ...input,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: STRLI_NVIDIA_DEFAULT_MODEL,
      apiKey: '',
    });
    const loaded = loadStrliProviderConfig()!;
    expect(loaded.apiKey).toBe('nvapi-env-fixture-secret');
    expect(describeStrliProviderConfig(loaded).apiKeyConfigured).toBe(true);
    expect(JSON.stringify(describeStrliProviderConfig(loaded))).not.toContain(
      'nvapi-env-fixture-secret',
    );

    saveStrliProviderConfig({
      ...input,
      baseUrl: 'https://other.example/v1',
      apiKey: '',
    });
    expect(loadStrliProviderConfig()?.apiKey).toBe('');
  });

  it('resolves saved local fallback only when active provider is non-local', () => {
    saveStrliProviderConfig({
      ...input,
      baseUrl: STRLI_LOCAL_BASE_URL,
      model: 'qwen2.5:3b',
      apiKey: '',
    });
    expect(loadStrliFallbackProviderConfig()).toBeUndefined();

    saveStrliProviderConfig({
      ...input,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: STRLI_NVIDIA_DEFAULT_MODEL,
      apiKey: 'nvidia-fixture-secret',
    });
    expect(loadStrliFallbackProviderConfig()).toMatchObject({
      baseUrl: STRLI_LOCAL_BASE_URL,
      model: 'qwen2.5:3b',
      apiKey: '',
    });
  });

  it('restores credentials only for their own complete endpoint across service switches', () => {
    saveStrliProviderConfig({
      ...input,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      apiKey: 'nvidia-fixture-secret',
    });
    saveStrliProviderConfig({
      ...input,
      baseUrl: 'http://127.0.0.1:8001/v1',
      model: 'local-model',
      apiKey: '',
    });
    expect(loadStrliProviderConfig()?.apiKey).toBe('');
    expect(getStrliProviderPreset('local').baseUrl).toBe(
      'http://127.0.0.1:8001/v1',
    );
    expect(getStrliProviderPreset('nvidia').apiKey).toBe(
      'nvidia-fixture-secret',
    );
    expect(
      loadStrliProviderConfigForEndpoint(STRLI_NVIDIA_BASE_URL + '/'),
    ).toMatchObject({ apiKey: 'nvidia-fixture-secret' });
    expect(
      loadStrliProviderConfigForEndpoint(STRLI_NVIDIA_BASE_URL + '/other'),
    ).toBeUndefined();
    expect(
      JSON.stringify(describeStrliProviderConfig(loadStrliProviderConfig()!)),
    ).not.toContain('nvidia-fixture-secret');
    clearStrliProviderConfig();
    expect(getStrliProviderPreset('nvidia').apiKey).toBe('');
  });

  it('removes an overwritten endpoint key rather than keeping it in saved history', () => {
    saveStrliProviderConfig({ ...input, apiKey: 'superseded-key' });
    saveStrliProviderConfig({ ...input, apiKey: '' });
    expect(fs.readFileSync(getStrliProviderPath(), 'utf8')).not.toContain(
      'superseded-key',
    );
    expect(loadStrliProviderConfigForEndpoint(input.baseUrl)?.apiKey).toBe('');
  });

  it('bounds saved endpoint profiles and retains the most recently used service', () => {
    for (let index = 0; index < 12; index++)
      saveStrliProviderConfig({
        ...input,
        baseUrl: `https://provider${index}.example/v1`,
      });
    expect(
      loadStrliProviderConfigForEndpoint('https://provider11.example/v1'),
    ).toBeDefined();
    expect(
      loadStrliProviderConfigForEndpoint('https://provider10.example/v1'),
    ).toBeDefined();
    expect(
      loadStrliProviderConfigForEndpoint('https://provider0.example/v1'),
    ).toBeUndefined();
  });
  it('rejects symlinks and publicly readable configuration', () => {
    saveStrliProviderConfig(input);
    const filename = getStrliProviderPath();
    fs.chmodSync(filename, 0o644);
    expect(() => loadStrliProviderConfig()).toThrow('0600');
    fs.renameSync(filename, filename + '.target');
    fs.symlinkSync(filename + '.target', filename);
    expect(() => loadStrliProviderConfig()).toThrow('0600');
  });
  it('does not include malformed configuration contents in errors', () => {
    saveStrliProviderConfig(input);
    fs.writeFileSync(getStrliProviderPath(), '{"apiKey":"private-test-key"');
    expect(() => loadStrliProviderConfig()).toThrow('有效的 JSON');
    try {
      loadStrliProviderConfig();
    } catch (error) {
      expect(String(error)).not.toContain(input.apiKey);
    }
  });
  it.each([
    { model: 'bad\nmodel' },
    { contextWindow: 1 },
    { contextWindow: 3.5 },
    { timeoutSeconds: 0 },
    { apiKey: 'key\nheader' },
    { version: 2 },
  ])('validates model configuration %j', (bad) => {
    expect(() => validateStrliProviderConfig({ ...input, ...bad })).toThrow();
  });
  it('forces provider auth even with Google environment variables and old selected auth', async () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    vi.stubEnv('GOOGLE_GENAI_USE_GCA', 'true');
    vi.stubEnv('GOOGLE_GENAI_USE_VERTEXAI', 'true');
    vi.stubEnv('GEMINI_API_KEY', 'must-not-be-used');
    saveStrliProviderConfig(input);
    expect(getAuthTypeFromEnv()).toBe(AuthType.STRLI_API);
    const config = await createContentGeneratorConfig(
      makeFakeConfig(),
      'oauth-personal' as AuthType,
    );
    expect(config.authType).toBe(AuthType.STRLI_API);
    expect(config.apiKey).toBeUndefined();
    expect(tokenLimit('gemini-flash')).toBe(65536);
    expect(outputTokenLimit('gemini-flash')).toBeUndefined();
  });

  it('leaves no partial migration and can retry after a copy fails', () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    const legacy = path.join(directory, '.gemini');
    const target = path.join(directory, '.strli');
    fs.mkdirSync(legacy);
    fs.writeFileSync(path.join(legacy, 'settings.json'), '{}');
    fs.writeFileSync(path.join(legacy, 'state.json'), '{}');
    const copy = vi.mocked(fs.cpSync);
    const actualCopy = copy.getMockImplementation()!;
    copy.mockImplementationOnce(actualCopy).mockImplementationOnce(() => {
      throw new Error('simulated copy failure');
    });
    expect(migrateLegacyGeminiDirIfNeeded(directory)).toBe(false);
    expect(fs.existsSync(target)).toBe(false);
    expect(fs.readdirSync(directory)).toEqual(['.gemini']);
    expect(migrateLegacyGeminiDirIfNeeded(directory)).toBe(true);
    expect(fs.readdirSync(target).sort()).toEqual([
      'settings.json',
      'state.json',
    ]);
  });

  it('migrates only Agent-owned whitelist entries from .gemini to .strli and preserves antigravity-cli', () => {
    vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
    const isolatedHome = path.join(directory, 'isolated-home');
    vi.stubEnv('STRLI_HOME', isolatedHome);
    delete process.env['STRLI_CONFIG_DIR'];

    const legacyDir = path.join(isolatedHome, '.gemini');
    fs.mkdirSync(path.join(legacyDir, 'history', 'h1'), { recursive: true });
    fs.mkdirSync(path.join(legacyDir, 'antigravity-cli'), { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'settings.json'), '{"general":{}}\n');
    fs.writeFileSync(path.join(legacyDir, 'history', 'h1', 'chat.json'), '[]');
    fs.writeFileSync(
      path.join(legacyDir, 'antigravity-cli', 'keep.txt'),
      'do-not-touch',
    );

    expect(Storage.getGlobalGeminiDir()).toBe(
      path.join(isolatedHome, '.strli'),
    );
    expect(
      fs.readFileSync(
        path.join(isolatedHome, '.strli', 'settings.json'),
        'utf8',
      ),
    ).toBe('{"general":{}}\n');
    expect(
      fs.readFileSync(
        path.join(isolatedHome, '.strli', 'history', 'h1', 'chat.json'),
        'utf8',
      ),
    ).toBe('[]');
    expect(
      fs.existsSync(path.join(isolatedHome, '.strli', 'antigravity-cli')),
    ).toBe(false);
    expect(
      fs.readFileSync(
        path.join(legacyDir, 'antigravity-cli', 'keep.txt'),
        'utf8',
      ),
    ).toBe('do-not-touch');
    // Idempotent second call
    expect(migrateLegacyGeminiDirIfNeeded(isolatedHome)).toBe(false);
    // Respects STRLI_HOME for model.json too
    expect(getStrliProviderPath()).toBe(
      path.join(isolatedHome, '.config', 'strli', 'model.json'),
    );
  });
});
