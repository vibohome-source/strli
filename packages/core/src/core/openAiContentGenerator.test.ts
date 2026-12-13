/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createServer,
  type Server,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import {
  OpenAiContentGenerator,
  openAiMessages,
  resetFetchTimeoutCapacityForTest,
} from './openAiContentGenerator.js';
import type { StrliProviderConfig } from './strliProvider.js';
import { LlmRole } from '../telemetry/llmRole.js';
import { coreEvents } from '../utils/events.js';
import * as fetchUtils from '../utils/fetch.js';

describe('OpenAI-compatible HTTP adapter', () => {
  let server: Server;
  let provider: StrliProviderConfig;
  let handler: (request: IncomingMessage, response: ServerResponse) => void;
  const requests: Array<{
    path: string;
    authorization: string | undefined;
    body: Record<string, unknown>;
  }> = [];
  const request: GenerateContentParameters = {
    model: 'ignored-gemini-alias',
    contents: [{ role: 'user', parts: [{ text: '你好' }] }],
    config: {
      maxOutputTokens: 65536,
      temperature: 0.1,
      systemInstruction: 'You can use tools.',
      tools: [
        {
          functionDeclarations: [
            {
              name: 'read_file',
              parameters: {
                type: Type.OBJECT,
                properties: { file_path: { type: Type.STRING } },
                required: ['file_path'],
              },
            },
          ],
        },
      ],
    },
  };
  const sse = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
  const delta = (value: unknown, finish: string | null = null) => ({
    id: 'response-test',
    choices: [{ index: 0, delta: value, finish_reason: finish }],
  });
  const call = (name = 'read_file', args = '{"file_path":"/tmp/a"}') => ({
    id: 'call-one',
    type: 'function',
    function: { name, arguments: args },
  });
  const envelope = (message: unknown, finish = 'stop') => ({
    id: 'response-test',
    choices: [{ message, finish_reason: finish }],
    usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
  });
  async function collect(generator: OpenAiContentGenerator, input = request) {
    const chunks: GenerateContentResponse[] = [];
    for await (const chunk of await generator.generateContentStream(input))
      chunks.push(chunk);
    return chunks;
  }

  beforeEach(async () => {
    requests.length = 0;
    handler = (_request, response) =>
      response.end(JSON.stringify(envelope({ content: 'OK' })));
    server = createServer(async (incoming, response) => {
      let body = '';
      for await (const chunk of incoming) body += String(chunk);
      requests.push({
        path: incoming.url ?? '',
        authorization: incoming.headers.authorization,
        body: JSON.parse(body),
      });
      response.setHeader('Content-Type', 'application/json');
      handler(incoming, response);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing test server port');
    provider = {
      version: 1,
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
      model: 'configured-model',
      apiKey: 'private-fixture-key',
      contextWindow: 65536,
      timeoutSeconds: 5,
    };
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it('uses only the configured endpoint, model and key without Gemini sampling or output limits', async () => {
    const result = await new OpenAiContentGenerator(provider).generateContent(
      request,
    );
    expect(result.text).toBe('OK');
    expect(result.usageMetadata?.totalTokenCount).toBe(20);
    expect(requests[0]).toMatchObject({
      path: '/v1/chat/completions',
      authorization: 'Bearer private-fixture-key',
      body: {
        model: 'configured-model',
        stream: false,
        messages: [
          {
            role: 'system',
            content: expect.stringContaining('You can use tools.'),
          },
          { role: 'user', content: expect.stringContaining('你好') },
        ],
      },
    });
    expect(requests[0].body).not.toHaveProperty('max_tokens');
    expect(requests[0].body).not.toHaveProperty('max_completion_tokens');
    expect(requests[0].body).not.toHaveProperty('temperature');
    expect(requests[0].body['tools']).toEqual([
      {
        type: 'function',
        function: {
          name: 'read_file',
          parameters: {
            type: 'object',
            properties: { file_path: { type: 'string' } },
            required: ['file_path'],
          },
        },
      },
    ]);
  });

  it.each([
    ['qwen4-35b-a3b', LlmRole.UTILITY_COMPRESSOR, 'none'],
    ['qwen4-35b-a3b', LlmRole.MAIN, undefined],
    ['other-model', LlmRole.UTILITY_COMPRESSOR, undefined],
  ] as const)(
    'uses the local reasoning override for %s / %s',
    async (model, role, effort) => {
      const generator = new OpenAiContentGenerator({ ...provider, model });
      await generator.generateContent(request, 'test-turn', role);
      expect(requests[0].body['reasoning_effort']).toBe(effort);
    },
  );

  it('yields text before completion and decodes split UTF-8 network chunks', async () => {
    let finishResponse: (() => void) | undefined;
    handler = (_incoming, response) => {
      response.setHeader('Content-Type', 'text/event-stream');
      const first = Buffer.from(sse(delta({ content: '中文' })));
      const split = first.indexOf(Buffer.from('中')) + 1;
      response.write(first.subarray(0, split));
      response.write(first.subarray(split));
      finishResponse = () =>
        response.end(
          sse(delta({ content: '回答' }, 'stop')) +
            sse({
              choices: [],
              usage: {
                prompt_tokens: 7,
                completion_tokens: 3,
                total_tokens: 10,
              },
            }) +
            'data: [DONE]\n\n',
        );
    };
    const stream = await new OpenAiContentGenerator(
      provider,
    ).generateContentStream(request);
    const first = await stream.next();
    expect(first.value?.text).toBe('中文');
    expect(finishResponse).toBeDefined();
    finishResponse!();
    const rest: GenerateContentResponse[] = [];
    for await (const item of stream) rest.push(item);
    expect(rest.map((item) => item.text ?? '').join('')).toBe('回答');
    expect(rest.at(-1)?.usageMetadata?.totalTokenCount).toBe(10);
  });

  it('assembles native tool arguments and preserves call IDs in the tool result round trip', async () => {
    handler = (_incoming, response) => {
      response.setHeader('Content-Type', 'text/event-stream');
      response.end(
        sse(
          delta({
            tool_calls: [
              {
                index: 0,
                id: 'call-one',
                function: { name: 'read_file', arguments: '{"file_' },
              },
            ],
          }),
        ) +
          sse(
            delta(
              {
                tool_calls: [
                  { index: 0, function: { arguments: 'path":"/tmp/a"}' } },
                ],
              },
              'tool_calls',
            ),
          ) +
          'data: [DONE]\n\n',
      );
    };
    const chunks = await collect(new OpenAiContentGenerator(provider));
    const result = chunks.flatMap((item) => item.functionCalls ?? []);
    expect(result).toEqual([
      { id: 'call-one', name: 'read_file', args: { file_path: '/tmp/a' } },
    ]);
    expect(
      openAiMessages({
        model: 'x',
        contents: [
          { role: 'user', parts: [{ text: 'Read it' }] },
          { role: 'model', parts: [{ functionCall: result[0] }] },
          {
            role: 'user',
            parts: [
              {
                functionResponse: {
                  id: 'call-one',
                  name: 'read_file',
                  response: { output: 'contents' },
                },
              },
            ],
          },
        ],
      }),
    ).toEqual([
      { role: 'user', content: 'Read it' },
      { role: 'assistant', content: null, tool_calls: [call()] },
      {
        role: 'tool',
        tool_call_id: 'call-one',
        content: '{"output":"contents"}',
      },
    ]);
  });

  it.each([
    ['truncated', 'read_file', '{"file_path":', 'tool_calls', true],
    ['unknown', 'delete_everything', '{}', 'tool_calls', true],
    ['cutoff', 'read_file', '{}', 'length', true],
    ['disconnected', 'read_file', '{}', 'tool_calls', false],
    ['array arguments', 'read_file', '[]', 'tool_calls', true],
  ])(
    'never yields an unsafe %s tool call',
    async (_label, name, args, finish, done) => {
      handler = (_incoming, response) => {
        response.setHeader('Content-Type', 'text/event-stream');
        response.end(
          sse(
            delta({ tool_calls: [{ index: 0, ...call(name, args) }] }, finish),
          ) + (done ? 'data: [DONE]\n\n' : ''),
        );
      };
      const observed: GenerateContentResponse[] = [];
      await expect(
        (async () => {
          for await (const item of await new OpenAiContentGenerator(
            provider,
          ).generateContentStream(request))
            observed.push(item);
        })(),
      ).rejects.toThrow();
      expect(observed.flatMap((item) => item.functionCalls ?? [])).toEqual([]);
    },
  );

  it('supports a JSON response to a stream request and native tool calls in non-streaming responses', async () => {
    handler = (_incoming, response) =>
      response.end(
        JSON.stringify(envelope({ tool_calls: [call()] }, 'tool_calls')),
      );
    const result = await collect(new OpenAiContentGenerator(provider));
    expect(result[0].functionCalls?.[0].name).toBe('read_file');
  });
  it('redacts keys from provider errors while preserving the HTTP status', async () => {
    handler = (_incoming, response) => {
      response.statusCode = 401;
      response.end(
        JSON.stringify({
          error: {
            message: 'Rejected private-fixture-key and Bearer another-secret',
          },
        }),
      );
    };
    try {
      await new OpenAiContentGenerator(provider).generateContent(request);
      throw new Error('Expected HTTP error');
    } catch (error) {
      expect(error).toMatchObject({ status: 401 });
      expect(String(error)).toContain('[redacted]');
      expect(String(error)).not.toContain('private-fixture-key');
      expect(String(error)).not.toContain('another-secret');
    }
  });
  it('cancels the active HTTP response on abort', async () => {
    let closed: Promise<unknown> | undefined;
    handler = (_incoming, response) => {
      response.setHeader('Content-Type', 'text/event-stream');
      closed = once(response, 'close');
      response.write(sse(delta({ content: 'started' })));
    };
    const controller = new AbortController();
    const stream = await new OpenAiContentGenerator(
      provider,
    ).generateContentStream({
      ...request,
      config: { ...request.config, abortSignal: controller.signal },
    });
    await stream.next();
    controller.abort();
    await expect(stream.next()).rejects.toThrow();
    await closed;
  });
  it('estimates tokens locally and never sends text to an embedding service without configuration', async () => {
    const generator = new OpenAiContentGenerator(provider);
    expect(
      (await generator.countTokens({ model: 'x', contents: '中文' }))
        .totalTokens,
    ).toBeGreaterThan(2);
    await expect(
      generator.embedContent({ model: 'ignored', contents: 'text' }),
    ).rejects.toThrow('embeddingModel');
    expect(requests).toEqual([]);
  });
  it('uses the explicitly configured embedding model', async () => {
    handler = (_incoming, response) =>
      response.end(JSON.stringify({ data: [{ embedding: [0.1, 0.2] }] }));
    const result = await new OpenAiContentGenerator({
      ...provider,
      embeddingModel: 'configured-embedding',
    }).embedContent({ model: 'ignored-google-embedding', contents: 'hello' });
    expect(result.embeddings?.[0].values).toEqual([0.1, 0.2]);
    expect(requests[0]).toMatchObject({
      path: '/v1/embeddings',
      body: { model: 'configured-embedding', input: ['hello'] },
    });
  });

  it('rejects Google-only grounded tools without silently dropping them', async () => {
    await expect(
      new OpenAiContentGenerator(provider).generateContent({
        ...request,
        config: { tools: [{ googleSearch: {} }] },
      }),
    ).rejects.toThrow(
      '当前模型接口仅支持普通函数工具或 MCP 服务，不支持服务端内置工具。',
    );
    expect(requests).toEqual([]);
  });

  it('falls back to local backup provider on primary HTTP error without leaking primary key', async () => {
    const feedbackSpy = vi.spyOn(coreEvents, 'emitFeedback');
    const primary: StrliProviderConfig = {
      ...provider,
      baseUrl: `${provider.baseUrl}/primary`,
      model: 'primary-cloud-model',
      apiKey: 'primary-secret-key',
    };
    const fallback: StrliProviderConfig = {
      ...provider,
      baseUrl: `${provider.baseUrl}/fallback`,
      model: 'local-backup-model',
      apiKey: '',
    };
    handler = (incoming, response) => {
      if (incoming.url?.startsWith('/v1/primary/')) {
        response.statusCode = 503;
        response.end(JSON.stringify({ error: { message: 'unavailable' } }));
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: { role: 'assistant', content: 'from-local-backup' },
            },
          ],
        }),
      );
    };

    const result = await new OpenAiContentGenerator(
      primary,
      fallback,
    ).generateContent(request);
    expect(result.text).toBe('from-local-backup');
    expect(requests).toHaveLength(2);
    expect(requests[0].authorization).toBe('Bearer primary-secret-key');
    expect(requests[1].authorization).toBeUndefined();
    expect(requests[1].body['model']).toBe('local-backup-model');
    expect(feedbackSpy).toHaveBeenCalledWith(
      'warning',
      expect.stringContaining('local-backup-model'),
    );
    feedbackSpy.mockRestore();
  });

  it('falls back to local backup provider on generateContentStream primary error', async () => {
    const primary: StrliProviderConfig = {
      ...provider,
      baseUrl: `${provider.baseUrl}/primary`,
      model: 'primary-cloud-model',
      apiKey: 'primary-secret-key',
    };
    const fallback: StrliProviderConfig = {
      ...provider,
      baseUrl: `${provider.baseUrl}/fallback`,
      model: 'local-backup-model',
      apiKey: '',
    };
    handler = (incoming, response) => {
      if (incoming.url?.startsWith('/v1/primary/')) {
        response.statusCode = 502;
        response.end(JSON.stringify({ error: { message: 'bad gateway' } }));
        return;
      }
      response.setHeader('Content-Type', 'text/event-stream');
      response.write(sse(delta({ content: 'stream-backup-ok' }, 'stop')));
      response.end('data: [DONE]\n\n');
    };

    const stream = await new OpenAiContentGenerator(
      primary,
      fallback,
    ).generateContentStream(request);
    const texts: string[] = [];
    for await (const item of stream) {
      if (item.text) texts.push(item.text);
    }
    expect(texts.join('')).toBe('stream-backup-ok');
    expect(requests[1].body['model']).toBe('local-backup-model');
  });

  it('does not trigger fallback when aborted by user', async () => {
    const controller = new AbortController();
    controller.abort();
    const fallback: StrliProviderConfig = {
      ...provider,
      model: 'local-backup-model',
      apiKey: '',
    };
    await expect(
      new OpenAiContentGenerator(provider, fallback).generateContent({
        ...request,
        config: { ...request.config, abortSignal: controller.signal },
      }),
    ).rejects.toThrow();
    expect(requests).toEqual([]);
  });

  describe('Strli runtime identity injection', () => {
    let originalDistribution: string | undefined;

    beforeEach(() => {
      originalDistribution = process.env['STRLI_AGENT_DISTRIBUTION'];
      process.env['STRLI_AGENT_DISTRIBUTION'] = '1';
    });

    afterEach(() => {
      if (originalDistribution === undefined) {
        delete process.env['STRLI_AGENT_DISTRIBUTION'];
      } else {
        process.env['STRLI_AGENT_DISTRIBUTION'] = originalDistribution;
      }
    });

    it('injects active model and endpoint into system message without exposing apiKey', async () => {
      const result = await new OpenAiContentGenerator(provider).generateContent(
        request,
      );
      expect(result.text).toBe('OK');
      const messages = requests[0].body['messages'] as Array<{
        role: string;
        content: string;
      }>;
      const systemMessage = messages.find((msg) => msg.role === 'system');
      expect(systemMessage?.content).toContain('# Runtime Identity');
      expect(systemMessage?.content).toContain(
        'Active Model: configured-model',
      );
      expect(systemMessage?.content).toContain(
        `Provider Endpoint: ${provider.baseUrl}`,
      );
      expect(systemMessage?.content).toContain(
        'Never claim to be Google Gemini, Gemini 2.5 Pro',
      );
      expect(systemMessage?.content).not.toContain('private-fixture-key');
      const userMessage = messages.find((msg) => msg.role === 'user');
      expect(userMessage?.content.startsWith('你好')).toBe(true);
      expect(userMessage?.content.endsWith('</runtime_identity>')).toBe(true);
      expect(userMessage?.content).toContain('<runtime_identity>');
      expect(userMessage?.content).toContain('Active Model: configured-model');
      expect(userMessage?.content).not.toContain('private-fixture-key');
    });

    it('keeps user message untouched for non-local remote primary providers', async () => {
      const remotePrimary: StrliProviderConfig = {
        ...provider,
        baseUrl: 'https://integrate.api.nvidia.com/v1',
        model: 'nvidia/nemotron-3-ultra-550b-a55b',
        apiKey: 'remote-fixture-key',
      };
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify(envelope({ content: 'REMOTE-OK' })), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      try {
        const result = await new OpenAiContentGenerator(
          remotePrimary,
        ).generateContent(request);
        expect(result.text).toBe('REMOTE-OK');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const sentInit = fetchSpy.mock.calls[0]?.[1];
        const sentBody = JSON.parse(String(sentInit?.body)) as {
          messages: Array<{ role: string; content: string }>;
        };
        const systemMessage = sentBody.messages.find(
          (msg) => msg.role === 'system',
        );
        const userMessage = sentBody.messages.find(
          (msg) => msg.role === 'user',
        );
        expect(systemMessage?.content).toContain('# Runtime Identity');
        expect(systemMessage?.content).toContain(
          'Active Model: nvidia/nemotron-3-ultra-550b-a55b',
        );
        expect(userMessage?.content).toBe('你好');
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('injects fallback model identity when primary provider fails and falls back', async () => {
      const feedbackSpy = vi
        .spyOn(coreEvents, 'emitFeedback')
        .mockImplementation(() => undefined);
      const primary: StrliProviderConfig = {
        ...provider,
        baseUrl: `${provider.baseUrl}/primary`,
        model: 'primary-cloud-model',
        apiKey: 'primary-secret-key',
      };
      const fallback: StrliProviderConfig = {
        ...provider,
        baseUrl: `${provider.baseUrl}/fallback`,
        model: 'local-backup-model',
        apiKey: '',
      };
      handler = (incoming, response) => {
        if (incoming.url?.startsWith('/v1/primary/')) {
          response.statusCode = 503;
          response.end(JSON.stringify({ error: { message: 'unavailable' } }));
          return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.end(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'stop',
                message: { role: 'assistant', content: 'from-local-backup' },
              },
            ],
          }),
        );
      };

      try {
        const result = await new OpenAiContentGenerator(
          primary,
          fallback,
        ).generateContent(request);
        expect(result.text).toBe('from-local-backup');
        expect(requests).toHaveLength(2);
        const fallbackMessages = requests[1].body['messages'] as Array<{
          role: string;
          content: string;
        }>;
        const fallbackSystem = fallbackMessages.find(
          (msg) => msg.role === 'system',
        );
        expect(fallbackSystem?.content).toContain(
          'Active Model: local-backup-model',
        );
        expect(fallbackSystem?.content).toContain(
          `Provider Endpoint: ${fallback.baseUrl}`,
        );
        expect(fallbackSystem?.content).toContain(
          'Fallback Active: yes (switched from primary-cloud-model)',
        );
        expect(fallbackSystem?.content).not.toContain('primary-secret-key');
        const fallbackUser = fallbackMessages.find(
          (msg) => msg.role === 'user',
        );
        expect(fallbackUser?.content.startsWith('你好')).toBe(true);
        expect(fallbackUser?.content.endsWith('</runtime_identity>')).toBe(
          true,
        );
        expect(fallbackUser?.content).toContain('<runtime_identity>');
        expect(fallbackUser?.content).toContain(
          'Active Model: local-backup-model',
        );
        expect(fallbackUser?.content).toContain(
          'fallback from primary-cloud-model',
        );
        expect(fallbackUser?.content).not.toContain('primary-secret-key');
      } finally {
        feedbackSpy.mockRestore();
      }
    });

    it('deduplicates repeated streaming fn.name fragments and strips model tool prefixes', async () => {
      handler = (_incoming, response) => {
        response.setHeader('Content-Type', 'text/event-stream');
        response.write(
          sse(
            delta({
              tool_calls: [
                {
                  index: 0,
                  id: 'call-1',
                  function: { name: ' functions.read_file ', arguments: '' },
                },
              ],
            }),
          ),
        );
        response.write(
          sse(
            delta(
              {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call-1',
                    function: {
                      name: ' functions.read_file ',
                      arguments: '{"file_path":"/tmp/ok"}',
                    },
                  },
                ],
              },
              'tool_calls',
            ),
          ),
        );
        response.end('data: [DONE]\n\n');
      };

      const chunks = await collect(new OpenAiContentGenerator(provider));
      expect(chunks[0]?.functionCalls).toEqual([
        { name: 'read_file', id: 'call-1', args: { file_path: '/tmp/ok' } },
      ]);
    });

    it('self-heals via one-shot retry when model calls an unlisted or Plan-mode tool', async () => {
      let attempt = 0;
      handler = (_incoming, response) => {
        attempt += 1;
        response.setHeader('Content-Type', 'text/event-stream');
        if (attempt === 1) {
          response.end(
            sse(
              delta(
                {
                  tool_calls: [
                    {
                      index: 0,
                      id: 'call-bad',
                      function: {
                        name: 'run_shell_command',
                        arguments: '{"command":"ls"}',
                      },
                    },
                  ],
                },
                'tool_calls',
              ),
            ) + 'data: [DONE]\n\n',
          );
          return;
        }
        response.end(
          sse(delta({ content: '已切回文字回复，未执行受限工具。' }, 'stop')) +
            'data: [DONE]\n\n',
        );
      };

      const chunks = await collect(new OpenAiContentGenerator(provider));
      expect(requests).toHaveLength(2);
      const retryMessages = requests[1]?.body['messages'] as Array<{
        role: string;
        content: string;
      }>;
      const correction = retryMessages[retryMessages.length - 1];
      expect(correction?.role).toBe('user');
      expect(correction?.content).toContain('[Tool Call Rejected]');
      expect(correction?.content).toContain('run_shell_command');
      expect(correction?.content).toContain('read_file');
      expect(chunks.map((c) => c.text ?? '').join('')).toBe(
        '已切回文字回复，未执行受限工具。',
      );
      expect(chunks.flatMap((c) => c.functionCalls ?? [])).toEqual([]);
    });

    it('includes rejected tool name and Plan mode hint when retry also returns an unlisted tool', async () => {
      handler = (_incoming, response) => {
        response.end(
          JSON.stringify(
            envelope(
              {
                tool_calls: [call('delete_everything', '{}')],
              },
              'tool_calls',
            ),
          ),
        );
      };

      await expect(
        new OpenAiContentGenerator(provider).generateContent(request),
      ).rejects.toThrow(/delete_everything.*Plan/);
      expect(requests).toHaveLength(2);
    });

    it('raises undici global headersTimeout to match provider timeoutSeconds for slow responses', async () => {
      resetFetchTimeoutCapacityForTest();
      const timeoutSpy = vi.spyOn(fetchUtils, 'updateGlobalFetchTimeouts');
      // Simulate the overly tight global headersTimeout prior to OpenAiContentGenerator init.
      fetchUtils.updateGlobalFetchTimeouts(150, 5000);
      timeoutSpy.mockClear();

      handler = (_incoming, response) => {
        setTimeout(() => {
          response.end(JSON.stringify(envelope({ content: 'SLOW-OK' })));
        }, 350);
      };

      const slowProvider: StrliProviderConfig = {
        ...provider,
        timeoutSeconds: 180,
      };
      const result = await new OpenAiContentGenerator(
        slowProvider,
      ).generateContent(request);

      expect(timeoutSpy).toHaveBeenCalledWith(180_000, 300_000);
      expect(result.text).toBe('SLOW-OK');
      timeoutSpy.mockRestore();
      resetFetchTimeoutCapacityForTest();
      fetchUtils.updateGlobalFetchTimeouts(60_000, 300_000);
    });

    it('surfaces sanitized network error details without leaking apiKey on connection failures', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
        Object.assign(new TypeError('fetch failed'), {
          cause: Object.assign(
            new Error(`Headers Timeout Error with Bearer ${provider.apiKey}`),
            { code: 'UND_ERR_HEADERS_TIMEOUT' },
          ),
        }),
      );

      await expect(
        new OpenAiContentGenerator({
          ...provider,
          timeoutSeconds: 300,
        }).generateContent(request),
      ).rejects.toThrow(/UND_ERR_HEADERS_TIMEOUT.*当前超时 300s/);

      fetchSpy.mockRejectedValueOnce(
        new Error(`connect failed using ${provider.apiKey} Bearer secret-tok`),
      );
      let caughtMessage = '';
      try {
        await new OpenAiContentGenerator(provider).generateContent(request);
      } catch (error) {
        caughtMessage = error instanceof Error ? error.message : String(error);
      }
      expect(caughtMessage).toContain('无法连接模型接口或请求已超时');
      expect(caughtMessage).not.toContain(provider.apiKey);
      expect(caughtMessage).not.toContain('secret-tok');
      fetchSpy.mockRestore();
    });

    it('sets response.modelVersion to active provider or fallback model instead of internal gemini alias', async () => {
      const internalRequest: GenerateContentParameters = {
        ...request,
        model: 'gemini-3-flash-preview',
      };
      const nonStream = await new OpenAiContentGenerator(
        provider,
      ).generateContent(internalRequest);
      expect(nonStream.modelVersion).toBe('configured-model');

      handler = (_incoming, response) => {
        response.setHeader('Content-Type', 'text/event-stream');
        response.end(
          sse(delta({ content: 'hello ' })) +
            sse(delta({}, 'stop')) +
            'data: [DONE]\n\n',
        );
      };
      const streamed = await collect(new OpenAiContentGenerator(provider), {
        ...request,
        model: 'gemini-2.5-flash-lite',
      });
      expect(streamed.length).toBeGreaterThan(0);
      for (const item of streamed) {
        expect(item.modelVersion).toBe('configured-model');
      }

      handler = (_incoming, response) => {
        response.end(JSON.stringify(envelope({ content: 'FALLBACK-OK' })));
      };
      const unreachablePrimary: StrliProviderConfig = {
        ...provider,
        baseUrl: 'http://127.0.0.1:1/v1',
        model: 'cloud-model',
      };
      const localFallback: StrliProviderConfig = {
        ...provider,
        model: 'local-fallback-model',
      };
      const fallbackResult = await new OpenAiContentGenerator(
        unreachablePrimary,
        localFallback,
      ).generateContent(internalRequest);
      expect(fallbackResult.text).toBe('FALLBACK-OK');
      expect(fallbackResult.modelVersion).toBe('local-fallback-model');
    });
  });
});
