/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { WebSearchTool, type WebSearchToolParams } from './web-search.js';
import type { Config } from '../config/config.js';
import { GeminiClient } from '../core/client.js';
import { ToolErrorType } from './tool-error.js';
import { createMockMessageBus } from '../test-utils/mock-message-bus.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Mock GeminiClient and Config constructor
vi.mock('../core/client.js');
vi.mock('../config/config.js');

describe('WebSearchTool', () => {
  const abortSignal = new AbortController().signal;
  let mockGeminiClient: GeminiClient;
  let tool: WebSearchTool;

  beforeEach(() => {
    const mockConfigInstance = {
      getGeminiClient: () => mockGeminiClient,
      get geminiClient() {
        return mockGeminiClient;
      },
      getProxy: () => undefined,
      generationConfigService: {
        getResolvedConfig: vi.fn().mockImplementation(({ model }) => ({
          model,
          sdkConfig: {},
        })),
      },
    } as unknown as Config;
    (
      mockConfigInstance as unknown as { config: Config; promptId: string }
    ).config = mockConfigInstance;
    (
      mockConfigInstance as unknown as { config: Config; promptId: string }
    ).promptId = 'test-prompt-id';
    mockGeminiClient = new GeminiClient(mockConfigInstance);
    tool = new WebSearchTool(mockConfigInstance, createMockMessageBus());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('build', () => {
    it('should return an invocation for a valid query', () => {
      const params: WebSearchToolParams = { query: 'test query' };
      const invocation = tool.build(params);
      expect(invocation).toBeDefined();
      expect(invocation.params).toEqual(params);
    });

    it('should throw an error for an empty query', () => {
      const params: WebSearchToolParams = { query: '' };
      expect(() => tool.build(params)).toThrow(
        "The 'query' parameter cannot be empty.",
      );
    });

    it('should throw an error for a query with only whitespace', () => {
      const params: WebSearchToolParams = { query: '   ' };
      expect(() => tool.build(params)).toThrow(
        "The 'query' parameter cannot be empty.",
      );
    });
  });

  describe('getDescription', () => {
    it('should return a description of the search', () => {
      const params: WebSearchToolParams = { query: 'test query' };
      const invocation = tool.build(params);
      expect(invocation.getDescription()).toBe(
        'Searching the web for: "test query"',
      );
    });
  });

  describe('execute', () => {
    let configDir: string;

    beforeEach(() => {
      configDir = fs.mkdtempSync(
        path.join(os.tmpdir(), 'strli-websearch-exec-'),
      );
      vi.stubEnv('STRLI_CONFIG_DIR', configDir);
      vi.stubEnv('STRLI_SEARCH_PROVIDER', '');
      vi.stubEnv('STRLI_SEARXNG_URL', '');
      vi.stubEnv('TAVILY_API_KEY', '');
      vi.stubEnv('SERPER_API_KEY', '');
      vi.stubEnv('BRAVE_API_KEY', '');
      vi.stubEnv('GOOGLE_CSE_API_KEY', '');
      vi.stubEnv('GOOGLE_CSE_CX', '');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      fs.rmSync(configDir, { recursive: true, force: true });
    });

    it('should return search results for a successful query', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(
            `<rss><channel><item><title>Result Title</title><link>https://example.com/result</link><description>Here are your results.</description></item></channel></rss>`,
            { status: 200 },
          ),
        );
      vi.stubGlobal('fetch', fetchMock);

      const params: WebSearchToolParams = { query: 'successful query' };
      const invocation = tool.build(params);
      const result = await invocation.execute({ abortSignal });

      expect(result.llmContent).toContain(
        'Web search results for "successful query":',
      );
      expect(result.llmContent).toContain('<untrusted_context>');
      expect(result.llmContent).toContain('Result Title');
      expect(result.returnDisplay).toBe(
        'Search results for "successful query" returned (bing, 1 results).',
      );
      expect(result.sources).toEqual([
        { web: { uri: 'https://example.com/result', title: 'Result Title' } },
      ]);
    });

    it('should handle no search results found', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(`<rss><channel></channel></rss>`, { status: 200 }),
        );
      vi.stubGlobal('fetch', fetchMock);

      const params: WebSearchToolParams = { query: 'no results query' };
      const invocation = tool.build(params);
      const result = await invocation.execute({ abortSignal });

      expect(result.llmContent).toBe(
        'No search results or information found for query: "no results query"',
      );
      expect(result.returnDisplay).toBe('No information found.');
    });

    it('should return a WEB_SEARCH_FAILED error on failure', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('Backend failure', { status: 503 }));
      vi.stubGlobal('fetch', fetchMock);

      const params: WebSearchToolParams = { query: 'error query' };
      const invocation = tool.build(params);
      const result = await invocation.execute({ abortSignal });

      expect(result.error?.type).toBe(ToolErrorType.WEB_SEARCH_FAILED);
      expect(result.llmContent).toContain('Error during web search');
      expect(result.returnDisplay).toBe('Error performing web search.');
    });
  });

  describe('Strli distribution built-in web search', () => {
    let configDir: string;

    beforeEach(() => {
      configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'strli-tool-search-'));
      vi.stubEnv('STRLI_AGENT_DISTRIBUTION', '1');
      vi.stubEnv('STRLI_CONFIG_DIR', configDir);
      vi.stubEnv('STRLI_SEARCH_PROVIDER', '');
      vi.stubEnv('STRLI_SEARXNG_URL', '');
      vi.stubEnv('TAVILY_API_KEY', '');
      vi.stubEnv('SERPER_API_KEY', '');
      vi.stubEnv('BRAVE_API_KEY', '');
      vi.stubEnv('GOOGLE_CSE_API_KEY', '');
      vi.stubEnv('GOOGLE_CSE_CX', '');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      fs.rmSync(configDir, { recursive: true, force: true });
    });

    it('executes built-in compatible search without calling Gemini googleSearch tool', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(
            `<rss><channel><item><title>Strli Result</title><link>https://strlios.example/docs</link><description>Official docs</description></item></channel></rss>`,
            { status: 200 },
          ),
        );
      vi.stubGlobal('fetch', fetchMock);

      const invocation = tool.build({ query: 'strli docs' });
      const result = await invocation.execute({ abortSignal });

      expect(mockGeminiClient.generateContent).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(result.llmContent).toContain('<untrusted_context>');
      expect(result.llmContent).toContain('Strli Result');
      expect(result.llmContent).toContain(
        'Sources:\n[1] Strli Result (https://strlios.example/docs)',
      );
      expect(result.returnDisplay).toContain('(bing, 1 results)');
      expect(result.sources).toEqual([
        { web: { uri: 'https://strlios.example/docs', title: 'Strli Result' } },
      ]);
    });
  });
});
