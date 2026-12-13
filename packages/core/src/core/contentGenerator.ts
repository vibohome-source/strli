/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  CountTokensResponse,
  GenerateContentResponse,
  GenerateContentParameters,
  CountTokensParameters,
  EmbedContentResponse,
  EmbedContentParameters,
} from '@google/genai';
import type { Config } from '../config/config.js';
import { LoggingContentGenerator } from './loggingContentGenerator.js';
import { FakeContentGenerator } from './fakeContentGenerator.js';
import { RecordingContentGenerator } from './recordingContentGenerator.js';
import type { LlmRole } from '../telemetry/llmRole.js';
import {
  loadStrliFallbackProviderConfig,
  loadStrliProviderConfig,
} from './strliProvider.js';
import { OpenAiContentGenerator } from './openAiContentGenerator.js';

/**
 * Interface abstracting the core functionalities for generating content and counting tokens.
 */
export interface ContentGenerator {
  generateContent(
    request: GenerateContentParameters,
    userPromptId: string,
    role: LlmRole,
  ): Promise<GenerateContentResponse>;

  generateContentStream(
    request: GenerateContentParameters,
    userPromptId: string,
    role: LlmRole,
  ): Promise<AsyncGenerator<GenerateContentResponse>>;

  countTokens(request: CountTokensParameters): Promise<CountTokensResponse>;

  embedContent(request: EmbedContentParameters): Promise<EmbedContentResponse>;
}

export enum AuthType {
  STRLI_API = 'strli-api',
}

export function normalizeAuthType(_value?: string): AuthType {
  return AuthType.STRLI_API;
}

export function getAuthTypeFromEnv(): AuthType {
  return AuthType.STRLI_API;
}

export type ContentGeneratorConfig = {
  apiKey?: string;
  authType?: AuthType;
  proxy?: string;
  baseUrl?: string;
  customHeaders?: Record<string, string>;
};

export async function createContentGeneratorConfig(
  _config: Config,
  _authType: AuthType | undefined,
  _apiKey?: string,
  _baseUrl?: string,
  _customHeaders?: Record<string, string>,
): Promise<ContentGeneratorConfig> {
  return { authType: AuthType.STRLI_API };
}

export async function createContentGenerator(
  _config: ContentGeneratorConfig,
  gcConfig: Config,
  _sessionId?: string,
): Promise<ContentGenerator> {
  const generator = await (async () => {
    if (gcConfig.fakeResponsesNonStrict) {
      const fakeGenerator = await FakeContentGenerator.fromFile(
        gcConfig.fakeResponsesNonStrict,
        { nonStrict: true },
      );
      return new LoggingContentGenerator(fakeGenerator, gcConfig);
    }
    if (gcConfig.fakeResponses) {
      const fakeGenerator = await FakeContentGenerator.fromFile(
        gcConfig.fakeResponses,
      );
      return new LoggingContentGenerator(fakeGenerator, gcConfig);
    }

    const provider = loadStrliProviderConfig()!;
    const selected = gcConfig.getModel();
    const model =
      selected && !['auto', 'pro', 'flash', 'flash-lite'].includes(selected)
        ? selected
        : provider.model;
    gcConfig.setModel(model);
    const effectiveProvider = { ...provider, model };
    const fallback = loadStrliFallbackProviderConfig(effectiveProvider);
    return new LoggingContentGenerator(
      new OpenAiContentGenerator(effectiveProvider, fallback),
      gcConfig,
    );
  })();

  if (gcConfig.recordResponses) {
    return new RecordingContentGenerator(generator, gcConfig.recordResponses);
  }

  return generator;
}
