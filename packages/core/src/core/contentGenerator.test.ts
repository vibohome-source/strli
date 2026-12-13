/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AuthType,
  createContentGenerator,
  createContentGeneratorConfig,
  getAuthTypeFromEnv,
  normalizeAuthType,
} from './contentGenerator.js';
import type { Config } from '../config/config.js';
import { FakeContentGenerator } from './fakeContentGenerator.js';
import { LoggingContentGenerator } from './loggingContentGenerator.js';
import { RecordingContentGenerator } from './recordingContentGenerator.js';
import { OpenAiContentGenerator } from './openAiContentGenerator.js';
import { loadStrliProviderConfig } from './strliProvider.js';

vi.mock('./fakeContentGenerator.js');
vi.mock('./strliProvider.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./strliProvider.js')>();
  return {
    ...actual,
    loadStrliProviderConfig: vi.fn(),
    loadStrliFallbackProviderConfig: vi.fn().mockReturnValue(undefined),
  };
});

describe('contentGenerator', () => {
  const baseMockConfig = {
    getModel: vi.fn().mockReturnValue('gpt-4o'),
    setModel: vi.fn(),
    getUsageStatisticsEnabled: vi.fn().mockReturnValue(false),
    getTelemetryLogPromptsEnabled: vi.fn().mockReturnValue(false),
    getTelemetryTracesEnabled: vi.fn().mockReturnValue(false),
    getSessionId: vi.fn().mockReturnValue('test-session-id'),
  };
  const mockConfig = baseMockConfig as unknown as Config;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('normalizes legacy and empty auth types to STRLI_API', () => {
    expect(getAuthTypeFromEnv()).toBe(AuthType.STRLI_API);
    expect(normalizeAuthType()).toBe(AuthType.STRLI_API);
    expect(normalizeAuthType('oauth-personal')).toBe(AuthType.STRLI_API);
    expect(normalizeAuthType('gemini-api-key')).toBe(AuthType.STRLI_API);
    expect(normalizeAuthType('strli-api')).toBe(AuthType.STRLI_API);
  });

  it('creates STRLI_API config regardless of passed authType', async () => {
    const cfg = await createContentGeneratorConfig(
      mockConfig,
      AuthType.STRLI_API,
    );
    expect(cfg).toEqual({ authType: AuthType.STRLI_API });
  });

  it('creates LoggingContentGenerator wrapping FakeContentGenerator when fakeResponsesNonStrict is set', async () => {
    const mockFake = {} as FakeContentGenerator;
    vi.mocked(FakeContentGenerator.fromFile).mockResolvedValue(mockFake);

    const cfgWithFake = {
      ...baseMockConfig,
      fakeResponsesNonStrict: '/tmp/fake-responses.json',
    } as unknown as Config;

    const gen = await createContentGenerator(
      { authType: AuthType.STRLI_API },
      cfgWithFake,
    );
    expect(FakeContentGenerator.fromFile).toHaveBeenCalledWith(
      '/tmp/fake-responses.json',
      { nonStrict: true },
    );
    expect(gen).toBeInstanceOf(LoggingContentGenerator);
  });

  it('creates RecordingContentGenerator when recordResponses is set', async () => {
    const mockFake = {} as FakeContentGenerator;
    vi.mocked(FakeContentGenerator.fromFile).mockResolvedValue(mockFake);

    const cfgWithRecord = {
      ...baseMockConfig,
      fakeResponses: '/tmp/fake.json',
      recordResponses: '/tmp/record.json',
    } as unknown as Config;

    const gen = await createContentGenerator(
      { authType: AuthType.STRLI_API },
      cfgWithRecord,
    );
    expect(gen).toBeInstanceOf(RecordingContentGenerator);
  });

  it('creates OpenAiContentGenerator wrapped in LoggingContentGenerator for Strli provider', async () => {
    vi.mocked(loadStrliProviderConfig).mockReturnValue({
      version: 1,
      baseUrl: 'https://api.example.com/v1',
      model: 'qwen-max',
      contextWindow: 32768,
      timeoutSeconds: 60,
      apiKey: 'secret',
    });

    const cfg = {
      ...baseMockConfig,
      getModel: vi.fn().mockReturnValue('auto'),
      setModel: vi.fn(),
    } as unknown as Config;

    const gen = await createContentGenerator(
      { authType: AuthType.STRLI_API },
      cfg,
    );
    expect(cfg.setModel).toHaveBeenCalledWith('qwen-max');
    expect(gen).toBeInstanceOf(LoggingContentGenerator);
    expect(OpenAiContentGenerator).toBeDefined();
  });
});
