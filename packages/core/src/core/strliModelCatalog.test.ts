/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createServer, type Server, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { fetchStrliModels } from './strliModelCatalog.js';

describe('Strli live model discovery', () => {
  let server: Server;
  let baseUrl: string;
  let respond: (response: ServerResponse) => void;
  const requests: Array<{ path?: string; authorization?: string }> = [];
  beforeEach(async () => {
    requests.length = 0;
    respond = (response) =>
      response.end(JSON.stringify({ data: [{ id: 'local-coder' }] }));
    server = createServer((request, response) => {
      requests.push({
        path: request.url,
        authorization: request.headers.authorization,
      });
      response.setHeader('Content-Type', 'application/json');
      respond(response);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing fixture port');
    baseUrl = `http://127.0.0.1:${address.port}/v1`;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('discovers local models without credentials and forwards only an explicitly supplied service key', async () => {
    expect((await fetchStrliModels({ baseUrl })).models).toEqual([
      { id: 'local-coder' },
    ]);
    await fetchStrliModels({ baseUrl, apiKey: 'this-service-only' });
    expect(requests).toEqual([
      { path: '/v1/models', authorization: undefined },
      { path: '/v1/models', authorization: 'Bearer this-service-only' },
    ]);
  });
  it('filters non-chat entries, rejects terminal control characters, deduplicates and preserves context metadata', async () => {
    respond = (response) =>
      response.end(
        JSON.stringify({
          data: [
            { id: 'z-coder', context_length: 32768, owned_by: 'local' },
            { id: 'a-coder', capabilities: ['completion', 'tools'] },
            { id: 'a-coder' },
            { id: 'qwen3-embedding:4b' },
            { id: 'nvidia/rerank' },
            { id: 'fastino/gliner2-pii' },
            { id: 'vector-only', capabilities: ['embedding'] },
            { id: 'bad\x1b[1m' },
            { id: '' },
            { id: 12 },
            null,
          ],
        }),
      );
    const result = await fetchStrliModels({ baseUrl });
    expect(result.models).toEqual([
      { id: 'a-coder' },
      { id: 'z-coder', contextWindow: 32768, ownedBy: 'local' },
    ]);
    expect(result.excludedCount).toBe(4);
  });
  it('keeps an empty list empty without creating unavailable fallback models', async () => {
    respond = (response) => response.end('{"data":[]}');
    expect((await fetchStrliModels({ baseUrl })).models).toEqual([]);
  });
  it('retains unknown capabilities and explicit chat models instead of treating metadata as an allowlist', async () => {
    respond = (response) =>
      response.end(
        JSON.stringify({
          data: [
            { id: 'generic-coder', capabilities: ['text', 'code'] },
            { id: 'embedded-chat', capabilities: ['chat'] },
          ],
        }),
      );
    expect(
      (await fetchStrliModels({ baseUrl })).models.map((model) => model.id),
    ).toEqual(['embedded-chat', 'generic-coder']);
  });
  it('never reflects a provider key echoed into model metadata', async () => {
    respond = (response) =>
      response.end(
        JSON.stringify({
          data: [
            { id: 'private-fixture-key' },
            { id: 'coder', owned_by: 'private-fixture-key' },
          ],
        }),
      );
    const result = await fetchStrliModels({
      baseUrl,
      apiKey: 'private-fixture-key',
    });
    expect(result.models).toEqual([{ id: 'coder' }]);
  });
  it.each([401, 403, 404, 503])(
    'reports HTTP %s without reflecting secret-bearing server errors',
    async (status) => {
      respond = (response) => {
        response.statusCode = status;
        response.end('{"error":"private-key"}');
      };
      try {
        await fetchStrliModels({ baseUrl, apiKey: 'private-key' });
        throw new Error('Expected failure');
      } catch (error) {
        expect(String(error)).toContain(String(status));
        expect(String(error)).not.toContain('private-key');
      }
    },
  );
  it.each(['{"models":[]}', '{"data":null}', '<html>bad gateway</html>'])(
    'rejects an invalid model response %s',
    async (body) => {
      respond = (response) => response.end(body);
      await expect(fetchStrliModels({ baseUrl })).rejects.toThrow();
    },
  );
  it('does not follow redirects with a provider key', async () => {
    respond = (response) => {
      response.writeHead(302, { Location: baseUrl + '/other' });
      response.end();
    };
    await expect(
      fetchStrliModels({ baseUrl, apiKey: 'private-key' }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(1);
  });
  it('cancels an active response when the dialog switches services', async () => {
    let signalRequest: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      signalRequest = resolve;
    });
    respond = (response) => {
      response.write('{"data":[');
      signalRequest!();
    };
    const controller = new AbortController();
    const pending = fetchStrliModels({ baseUrl }, controller.signal);
    await started;
    controller.abort();
    await expect(pending).rejects.toThrow();
  });
});
