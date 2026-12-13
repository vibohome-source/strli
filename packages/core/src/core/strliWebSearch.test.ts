/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearStrliSearchConfig,
  describeStrliSearchConfig,
  executeStrliWebSearch,
  getStrliSearchConfigPath,
  loadStrliSearchConfig,
  parseBingRssXml,
  resolveEffectiveStrliSearchConfig,
  saveStrliSearchConfig,
} from './strliWebSearch.js';

function createTextResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}

describe('strliWebSearch', () => {
  let configDir: string;

  beforeEach(() => {
    configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'strli-search-test-'));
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
    vi.restoreAllMocks();
    fs.rmSync(configDir, { recursive: true, force: true });
  });

  describe('parseBingRssXml', () => {
    it('extracts items, decodes entities, filters bad URLs, deduplicates, and caps results', () => {
      const xml = `<?xml version="1.0" encoding="utf-8" ?>
        <rss version="2.0"><channel>
          <item>
            <title><![CDATA[Debian &amp; <b>Linux</b> &#39;Trixie&#x27;]]></title>
            <link>https://www.debian.org/releases/trixie/</link>
            <description><![CDATA[Latest &quot;testing&quot; &amp; release notes &lt;v13&gt;]]></description>
          </item>
          <item>
            <title>Duplicate URL</title>
            <link>https://www.debian.org/releases/trixie/</link>
            <description>Should be skipped</description>
          </item>
          <item>
            <title>Unsafe URL</title>
            <link>javascript:alert(1)</link>
            <description>Blocked scheme</description>
          </item>
          <item>
            <title>Second Result</title>
            <link>https://wiki.debian.org/DebianTrixie</link>
            <description>Wiki overview</description>
          </item>
          <item>
            <title>Third Result</title>
            <link>https://example.org/3</link>
            <description>Beyond cap</description>
          </item>
        </channel></rss>`;

      const items = parseBingRssXml(xml, 2);
      expect(items).toEqual([
        {
          title: "Debian & Linux 'Trixie'",
          url: 'https://www.debian.org/releases/trixie/',
          snippet: 'Latest "testing" & release notes <v13>',
        },
        {
          title: 'Second Result',
          url: 'https://wiki.debian.org/DebianTrixie',
          snippet: 'Wiki overview',
        },
      ]);
    });
  });

  describe('config persistence and resolution', () => {
    it('saves 0600 config atomically, describes without leaking apiKey, and clears', () => {
      const saved = saveStrliSearchConfig({
        version: 1,
        provider: 'tavily',
        apiKey: 'tvly-secret-12345',
        maxResults: 6,
        timeoutSeconds: 12,
      });
      expect(saved.provider).toBe('tavily');

      const configPath = getStrliSearchConfigPath();
      const stat = fs.statSync(configPath);
      expect(stat.mode & 0o777).toBe(0o600);

      const loaded = loadStrliSearchConfig(true);
      expect(loaded).toEqual(saved);

      const described = describeStrliSearchConfig(saved);
      expect(described.apiKeyConfigured).toBe(true);
      expect(JSON.stringify(described)).not.toContain('tvly-secret-12345');

      const effective = resolveEffectiveStrliSearchConfig();
      expect(effective.provider).toBe('tavily');
      expect(effective.source).toBe('config');

      clearStrliSearchConfig();
      expect(loadStrliSearchConfig(false)).toBeUndefined();
      expect(resolveEffectiveStrliSearchConfig()).toMatchObject({
        provider: 'bing',
        source: 'default',
      });
    });

    it('auto-detects env backend when no stored override is set', () => {
      vi.stubEnv('STRLI_SEARXNG_URL', 'http://127.0.0.1:8080/search/');
      expect(resolveEffectiveStrliSearchConfig()).toMatchObject({
        provider: 'searxng',
        source: 'env',
        baseUrl: 'http://127.0.0.1:8080',
      });
    });

    it('rejects non-loopback HTTP SearXNG URLs', () => {
      expect(() =>
        saveStrliSearchConfig({
          version: 1,
          provider: 'searxng',
          baseUrl: 'http://search.example.com',
          maxResults: 8,
          timeoutSeconds: 15,
        }),
      ).toThrow('HTTPS');
    });
  });

  describe('backend execution', () => {
    it('falls back from www.bing.com to cn.bing.com RSS and formats sources', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(createTextResponse('unavailable', 503))
        .mockResolvedValueOnce(
          createTextResponse(
            `<rss><channel><item><title>Debian Trixie</title><link>https://www.debian.org/</link><description>Release info</description></item></channel></rss>`,
          ),
        );

      const result = await executeStrliWebSearch('Debian 13', {
        fetchImpl: fetchMock,
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain('www.bing.com');
      expect(String(fetchMock.mock.calls[1]?.[0])).toContain('cn.bing.com');
      expect(result.provider).toBe('bing');
      expect(result.items).toHaveLength(1);
      expect(result.formattedText).toContain('[1] Debian Trixie');
      expect(result.formattedText).toContain(
        'Sources:\n[1] Debian Trixie (https://www.debian.org/)',
      );
      expect(result.sources).toEqual([
        { web: { uri: 'https://www.debian.org/', title: 'Debian Trixie' } },
      ]);
    });

    it('rejects CAPTCHA challenge responses without bypassing', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          createTextResponse('<html><body>Please verify you are human (captcha)</body></html>'),
        );

      await expect(
        executeStrliWebSearch('blocked', { fetchImpl: fetchMock }),
      ).rejects.toThrow('人机校验');
    });

    it('supports searxng, tavily, serper, brave, and google-cse backends', async () => {
      const searxFetch = vi.fn<typeof fetch>().mockResolvedValue(
        createTextResponse(
          JSON.stringify({
            results: [
              { title: 'S1', url: 'https://s.example/1', content: 'desc' },
            ],
          }),
        ),
      );
      const searxRes = await executeStrliWebSearch('q1', {
        fetchImpl: searxFetch,
        configOverride: {
          provider: 'searxng',
          source: 'config',
          baseUrl: 'http://127.0.0.1:8080',
          maxResults: 5,
          timeoutSeconds: 10,
        },
      });
      expect(String(searxFetch.mock.calls[0]?.[0])).toBe(
        'http://127.0.0.1:8080/search?format=json&q=q1',
      );
      expect(searxRes.items[0]?.title).toBe('S1');

      const tavilyFetch = vi.fn<typeof fetch>().mockResolvedValue(
        createTextResponse(
          JSON.stringify({
            answer: 'Direct answer',
            results: [
              { title: 'T1', url: 'https://t.example/1', content: 't-desc' },
            ],
          }),
        ),
      );
      const tavilyRes = await executeStrliWebSearch('q2', {
        fetchImpl: tavilyFetch,
        configOverride: {
          provider: 'tavily',
          source: 'env',
          apiKey: 'tvly-key',
          maxResults: 4,
          timeoutSeconds: 10,
        },
      });
      expect(tavilyRes.answer).toBe('Direct answer');
      expect(tavilyRes.formattedText).toContain('Direct answer');

      const serperFetch = vi.fn<typeof fetch>().mockResolvedValue(
        createTextResponse(
          JSON.stringify({
            answerBox: { snippet: 'Box snippet' },
            organic: [
              { title: 'G1', link: 'https://g.example/1', snippet: 'g-desc' },
            ],
          }),
        ),
      );
      const serperRes = await executeStrliWebSearch('q3', {
        fetchImpl: serperFetch,
        configOverride: {
          provider: 'serper',
          source: 'env',
          apiKey: 'serper-key',
          maxResults: 4,
          timeoutSeconds: 10,
        },
      });
      expect(serperRes.answer).toBe('Box snippet');
      expect(serperRes.items[0]?.url).toBe('https://g.example/1');

      const braveFetch = vi.fn<typeof fetch>().mockResolvedValue(
        createTextResponse(
          JSON.stringify({
            web: {
              results: [
                { title: 'B1', url: 'https://b.example/1', description: 'b-desc' },
              ],
            },
          }),
        ),
      );
      const braveRes = await executeStrliWebSearch('q4', {
        fetchImpl: braveFetch,
        configOverride: {
          provider: 'brave',
          source: 'env',
          apiKey: 'brave-key',
          maxResults: 4,
          timeoutSeconds: 10,
        },
      });
      expect(braveRes.items[0]?.snippet).toBe('b-desc');

      const cseFetch = vi.fn<typeof fetch>().mockResolvedValue(
        createTextResponse(
          JSON.stringify({
            items: [
              { title: 'C1', link: 'https://c.example/1', snippet: 'c-desc' },
            ],
          }),
        ),
      );
      const cseRes = await executeStrliWebSearch('q5', {
        fetchImpl: cseFetch,
        configOverride: {
          provider: 'google-cse',
          source: 'env',
          apiKey: 'cse-key',
          cx: 'cx-123',
          maxResults: 4,
          timeoutSeconds: 10,
        },
      });
      expect(String(cseFetch.mock.calls[0]?.[0])).toContain('cx=cx-123');
      expect(cseRes.items[0]?.title).toBe('C1');
    });
  });
});
