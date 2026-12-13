/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getStrliProviderPath } from './strliProvider.js';

export type StrliSearchProvider =
  | 'auto'
  | 'bing'
  | 'searxng'
  | 'tavily'
  | 'serper'
  | 'brave'
  | 'google-cse';

export type StrliSearchEffectiveProvider = Exclude<StrliSearchProvider, 'auto'>;

export interface StrliSearchConfig {
  version: 1;
  provider: StrliSearchProvider;
  baseUrl?: string;
  apiKey?: string;
  cx?: string;
  maxResults: number;
  timeoutSeconds: number;
}

export interface EffectiveStrliSearchConfig {
  provider: StrliSearchEffectiveProvider;
  source: 'config' | 'env' | 'default';
  baseUrl?: string;
  apiKey?: string;
  cx?: string;
  maxResults: number;
  timeoutSeconds: number;
}

export interface StrliWebSearchItem {
  title: string;
  url: string;
  snippet: string;
}

export interface StrliWebSearchResult {
  provider: StrliSearchEffectiveProvider;
  answer?: string;
  items: StrliWebSearchItem[];
  formattedText: string;
  sources: Array<{ web: { uri: string; title: string } }>;
}

export interface ExecuteStrliWebSearchOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  configOverride?: EffectiveStrliSearchConfig;
}

export const STRLI_SEARCH_PROVIDERS: readonly StrliSearchProvider[] = [
  'auto',
  'bing',
  'searxng',
  'tavily',
  'serper',
  'brave',
  'google-cse',
] as const;

export const STRLI_SEARCH_DEFAULTS = {
  provider: 'auto' as StrliSearchProvider,
  maxResults: 8,
  timeoutSeconds: 15,
} as const;

const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_CONFIG_BYTES = 65536;
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 StrliAgent/0.5';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isStrliSearchProvider(
  value: unknown,
): value is StrliSearchProvider {
  return (
    typeof value === 'string' &&
    STRLI_SEARCH_PROVIDERS.some((candidate) => candidate === value)
  );
}

export function getStrliSearchConfigPath(): string {
  return path.join(path.dirname(getStrliProviderPath()), 'search.json');
}

export function normalizeStrliSearchBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('搜索服务地址必须是完整的 HTTP(S) URL。');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('搜索服务地址不能包含账号、密码、查询参数或片段。');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    url.protocol === 'http:' &&
    !['localhost', '127.0.0.1', '::1'].includes(host)
  ) {
    throw new Error('远程搜索服务请使用 HTTPS；本机服务可以使用 HTTP。');
  }
  url.pathname = url.pathname.replace(/\/search\/?$/, '').replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}

function validateAsciiSecret(value: unknown, label: string): string {
  if (value === undefined || value === '') return '';
  if (
    typeof value !== 'string' ||
    value.length > 16384 ||
    /[^\x21-\x7e]/.test(value)
  ) {
    throw new Error(`${label} 只能包含可打印的非空白 ASCII 字符。`);
  }
  return value;
}

export function validateStrliSearchConfig(value: unknown): StrliSearchConfig {
  if (!isRecord(value)) {
    throw new Error('搜索配置必须是 JSON 对象。');
  }
  if (value['version'] !== undefined && value['version'] !== 1) {
    throw new Error('不支持这个搜索配置文件版本。');
  }
  const providerRaw = value['provider'] ?? STRLI_SEARCH_DEFAULTS.provider;
  if (!isStrliSearchProvider(providerRaw)) {
    throw new Error(
      `不支持的搜索后端 "${String(providerRaw)}"；可选值：${STRLI_SEARCH_PROVIDERS.join(', ')}。`,
    );
  }
  const maxResults = value['maxResults'] ?? STRLI_SEARCH_DEFAULTS.maxResults;
  if (
    !Number.isInteger(maxResults) ||
    Number(maxResults) < 1 ||
    Number(maxResults) > 20
  ) {
    throw new Error('maxResults 必须是 1 到 20 之间的整数。');
  }
  const timeoutSeconds =
    value['timeoutSeconds'] ?? STRLI_SEARCH_DEFAULTS.timeoutSeconds;
  if (
    typeof timeoutSeconds !== 'number' ||
    !Number.isFinite(timeoutSeconds) ||
    timeoutSeconds < 3 ||
    timeoutSeconds > 60
  ) {
    throw new Error('timeoutSeconds 必须是 3 到 60 秒之间的数字。');
  }

  let baseUrl: string | undefined;
  if (isString(value['baseUrl']) && value['baseUrl'].trim()) {
    baseUrl = normalizeStrliSearchBaseUrl(value['baseUrl']);
  } else if (providerRaw === 'searxng') {
    throw new Error('使用 searxng 搜索后端时必须填写 --base-url。');
  }

  const apiKey = validateAsciiSecret(value['apiKey'], 'API Key');

  let cx: string | undefined;
  if (isString(value['cx']) && value['cx'].trim()) {
    const trimmedCx = value['cx'].trim();
    if (trimmedCx.length > 256 || /\p{Cc}/u.test(trimmedCx)) {
      throw new Error('Google CSE CX 无效。');
    }
    cx = trimmedCx;
  }

  return {
    version: 1,
    provider: providerRaw,
    ...(baseUrl ? { baseUrl } : {}),
    ...(apiKey ? { apiKey } : {}),
    ...(cx ? { cx } : {}),
    maxResults: Number(maxResults),
    timeoutSeconds,
  };
}

function readSearchDocument(required: boolean): unknown {
  const filename = getStrliSearchConfigPath();
  let info: fs.Stats;
  try {
    info = fs.lstatSync(filename);
  } catch (error) {
    if (
      !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
    ) {
      throw error;
    }
    if (!required) return undefined;
    throw new Error('尚未配置搜索后端，运行 strli search set 进行配置。');
  }
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    (process.getuid && info.uid !== process.getuid()) ||
    (info.mode & 0o077) !== 0
  ) {
    throw new Error('搜索配置必须是当前用户拥有的普通文件，权限必须为 0600。');
  }
  if (info.size > MAX_CONFIG_BYTES) {
    throw new Error('搜索配置文件过大。');
  }
  try {
    return JSON.parse(fs.readFileSync(filename, 'utf8'));
  } catch {
    throw new Error('搜索配置文件不是有效的 JSON；请重新配置。');
  }
}

export function loadStrliSearchConfig(
  required = false,
): StrliSearchConfig | undefined {
  const value = readSearchDocument(required);
  return value === undefined ? undefined : validateStrliSearchConfig(value);
}

export function saveStrliSearchConfig(value: unknown): StrliSearchConfig {
  const config = validateStrliSearchConfig(value);
  const filename = getStrliSearchConfigPath();
  const directory = path.dirname(filename);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const dirInfo = fs.lstatSync(directory);
  if (
    !dirInfo.isDirectory() ||
    dirInfo.isSymbolicLink() ||
    (process.getuid && dirInfo.uid !== process.getuid())
  ) {
    throw new Error('搜索配置目录必须归当前用户所有，不能是符号链接。');
  }
  fs.chmodSync(directory, 0o700);
  const temporary = path.join(directory, `.search-${randomUUID()}.tmp`);
  try {
    const fd = fs.openSync(
      temporary,
      fs.constants.O_WRONLY |
        fs.constants.O_CREAT |
        fs.constants.O_EXCL |
        fs.constants.O_NOFOLLOW,
      0o600,
    );
    try {
      const serialized = JSON.stringify(config, null, 2) + '\n';
      if (Buffer.byteLength(serialized) > MAX_CONFIG_BYTES) {
        throw new Error('搜索配置文件过大。');
      }
      fs.writeFileSync(fd, serialized);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, filename);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return config;
}

export function clearStrliSearchConfig(): void {
  fs.rmSync(getStrliSearchConfigPath(), { force: true });
}

export function describeStrliSearchConfig(
  config: StrliSearchConfig | EffectiveStrliSearchConfig,
): Omit<StrliSearchConfig, 'apiKey' | 'version'> & {
  version?: 1;
  apiKeyConfigured: boolean;
  source?: 'config' | 'env' | 'default';
} {
  const { apiKey, ...rest } = config;
  return { ...rest, apiKeyConfigured: Boolean(apiKey) };
}

function readEnvTrimmed(name: string): string {
  return process.env[name]?.trim() ?? '';
}

function resolveEnvBackend(
  baseDefaults: Pick<StrliSearchConfig, 'maxResults' | 'timeoutSeconds'>,
): EffectiveStrliSearchConfig | undefined {
  const explicitProvider = readEnvTrimmed('STRLI_SEARCH_PROVIDER');
  const searxngUrl = readEnvTrimmed('STRLI_SEARXNG_URL');
  const tavilyKey = readEnvTrimmed('TAVILY_API_KEY');
  const serperKey = readEnvTrimmed('SERPER_API_KEY');
  const braveKey = readEnvTrimmed('BRAVE_API_KEY');
  const googleKey = readEnvTrimmed('GOOGLE_CSE_API_KEY');
  const googleCx = readEnvTrimmed('GOOGLE_CSE_CX');

  if (explicitProvider && explicitProvider !== 'auto') {
    if (!isStrliSearchProvider(explicitProvider)) {
      throw new Error(`环境变量 STRLI_SEARCH_PROVIDER 无效：${explicitProvider}`);
    }
    if (explicitProvider === 'searxng') {
      if (!searxngUrl) {
        throw new Error(
          'STRLI_SEARCH_PROVIDER=searxng 需要同时设置 STRLI_SEARXNG_URL。',
        );
      }
      return {
        provider: 'searxng',
        source: 'env',
        baseUrl: normalizeStrliSearchBaseUrl(searxngUrl),
        ...baseDefaults,
      };
    }
    if (explicitProvider === 'tavily') {
      return {
        provider: 'tavily',
        source: 'env',
        ...(tavilyKey ? { apiKey: tavilyKey } : {}),
        ...baseDefaults,
      };
    }
    if (explicitProvider === 'serper') {
      return {
        provider: 'serper',
        source: 'env',
        ...(serperKey ? { apiKey: serperKey } : {}),
        ...baseDefaults,
      };
    }
    if (explicitProvider === 'brave') {
      return {
        provider: 'brave',
        source: 'env',
        ...(braveKey ? { apiKey: braveKey } : {}),
        ...baseDefaults,
      };
    }
    if (explicitProvider === 'google-cse') {
      return {
        provider: 'google-cse',
        source: 'env',
        ...(googleKey ? { apiKey: googleKey } : {}),
        ...(googleCx ? { cx: googleCx } : {}),
        ...baseDefaults,
      };
    }
    return {
      provider: 'bing',
      source: 'env',
      ...baseDefaults,
    };
  }

  if (searxngUrl) {
    return {
      provider: 'searxng',
      source: 'env',
      baseUrl: normalizeStrliSearchBaseUrl(searxngUrl),
      ...baseDefaults,
    };
  }
  if (tavilyKey) {
    return {
      provider: 'tavily',
      source: 'env',
      apiKey: tavilyKey,
      ...baseDefaults,
    };
  }
  if (serperKey) {
    return {
      provider: 'serper',
      source: 'env',
      apiKey: serperKey,
      ...baseDefaults,
    };
  }
  if (braveKey) {
    return {
      provider: 'brave',
      source: 'env',
      apiKey: braveKey,
      ...baseDefaults,
    };
  }
  if (googleKey && googleCx) {
    return {
      provider: 'google-cse',
      source: 'env',
      apiKey: googleKey,
      cx: googleCx,
      ...baseDefaults,
    };
  }

  return undefined;
}

export function resolveEffectiveStrliSearchConfig(): EffectiveStrliSearchConfig {
  const stored = loadStrliSearchConfig(false);
  const baseDefaults = {
    maxResults: stored?.maxResults ?? STRLI_SEARCH_DEFAULTS.maxResults,
    timeoutSeconds:
      stored?.timeoutSeconds ?? STRLI_SEARCH_DEFAULTS.timeoutSeconds,
  };

  if (stored && stored.provider !== 'auto') {
    const provider = stored.provider;
    let apiKey = stored.apiKey;
    let baseUrl = stored.baseUrl;
    let cx = stored.cx;
    if (!apiKey) {
      if (provider === 'tavily') apiKey = readEnvTrimmed('TAVILY_API_KEY');
      else if (provider === 'serper') apiKey = readEnvTrimmed('SERPER_API_KEY');
      else if (provider === 'brave') apiKey = readEnvTrimmed('BRAVE_API_KEY');
      else if (provider === 'google-cse') {
        apiKey = readEnvTrimmed('GOOGLE_CSE_API_KEY');
      }
    }
    if (!baseUrl && provider === 'searxng') {
      const envUrl = readEnvTrimmed('STRLI_SEARXNG_URL');
      if (envUrl) baseUrl = normalizeStrliSearchBaseUrl(envUrl);
    }
    if (!cx && provider === 'google-cse') {
      cx = readEnvTrimmed('GOOGLE_CSE_CX');
    }
    return {
      provider,
      source: 'config',
      ...(baseUrl ? { baseUrl } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(cx ? { cx } : {}),
      ...baseDefaults,
    };
  }

  const envBackend = resolveEnvBackend(baseDefaults);
  if (envBackend) {
    return envBackend;
  }

  return {
    provider: 'bing',
    source: 'default',
    ...baseDefaults,
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function cleanText(raw: string): string {
  const unwrapped = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(unwrapped).replace(/\s+/g, ' ').trim();
}

function normalizeHttpUrl(raw: string): string | undefined {
  const decoded = decodeXmlEntities(raw).trim();
  if (!decoded) return undefined;
  try {
    const parsed = new URL(decoded);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function extractXmlTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = regex.exec(block);
  return match ? match[1] : '';
}

export function parseBingRssXml(
  xml: string,
  maxResults: number = STRLI_SEARCH_DEFAULTS.maxResults,
): StrliWebSearchItem[] {
  const items: StrliWebSearchItem[] = [];
  const seenUrls = new Set<string>();
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while (
    (match = itemRegex.exec(xml)) !== null &&
    items.length < maxResults
  ) {
    const block = match[1];
    const url = normalizeHttpUrl(extractXmlTag(block, 'link'));
    if (!url || seenUrls.has(url)) continue;

    const title = cleanText(extractXmlTag(block, 'title')) || url;
    const snippet = cleanText(extractXmlTag(block, 'description'));
    seenUrls.add(url);
    items.push({ title, url, snippet });
  }

  return items;
}

function looksLikeAntiBotChallenge(body: string): boolean {
  const lower = body.toLowerCase();
  return (
    !lower.includes('<item') &&
    (lower.includes('captcha') ||
      lower.includes('verify you are human') ||
      lower.includes('are you a robot') ||
      lower.includes('challenge-form') ||
      lower.includes('turnstile'))
  );
}

async function fetchTextWithLimit(
  url: string,
  init: RequestInit,
  timeoutSeconds: number,
  externalSignal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; ok: boolean; body: string }> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    controller.abort(new Error(`搜索请求超时（${timeoutSeconds}s）`));
  }, timeoutSeconds * 1000);

  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    if (!response.body) {
      return { status: response.status, ok: response.ok, body: '' };
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          const remaining = MAX_RESPONSE_BYTES - totalBytes;
          if (remaining <= 0) break;
          const slice =
            value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          totalBytes += slice.byteLength;
          if (totalBytes >= MAX_RESPONSE_BYTES) {
            await reader.cancel().catch(() => {});
            break;
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      status: response.status,
      ok: response.ok,
      body: new TextDecoder().decode(merged),
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchJsonRecord(
  url: string,
  init: RequestInit,
  timeoutSeconds: number,
  externalSignal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> {
  const res = await fetchTextWithLimit(
    url,
    init,
    timeoutSeconds,
    externalSignal,
    fetchImpl,
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.body.slice(0, 200)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new Error('搜索服务返回了无效的 JSON 响应。');
  }
  if (!isRecord(parsed)) {
    throw new Error('搜索服务返回的数据结构无效。');
  }
  return parsed;
}

function normalizeItems(
  rawItems: Array<{ title?: unknown; url?: unknown; snippet?: unknown }>,
  maxResults: number,
): StrliWebSearchItem[] {
  const result: StrliWebSearchItem[] = [];
  const seen = new Set<string>();
  for (const raw of rawItems) {
    if (result.length >= maxResults) break;
    if (!isString(raw.url)) continue;
    const url = normalizeHttpUrl(raw.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const title = isString(raw.title) ? raw.title.trim() || url : url;
    const snippet = isString(raw.snippet) ? raw.snippet.replace(/\s+/g, ' ').trim() : '';
    result.push({ title, url, snippet });
  }
  return result;
}

async function searchBingRss(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ items: StrliWebSearchItem[] }> {
  const encodedQuery = encodeURIComponent(query);
  const endpoints = [
    `https://www.bing.com/search?format=rss&q=${encodedQuery}`,
    `https://cn.bing.com/search?format=rss&q=${encodedQuery}`,
  ];
  let lastError: unknown;
  let sawCaptcha = false;

  for (const endpoint of endpoints) {
    if (options.signal?.aborted) {
      throw options.signal.reason instanceof Error
        ? options.signal.reason
        : new Error('Aborted');
    }
    try {
      const res = await fetchTextWithLimit(
        endpoint,
        {
          method: 'GET',
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
          },
        },
        cfg.timeoutSeconds,
        options.signal,
        options.fetchImpl,
      );
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      if (looksLikeAntiBotChallenge(res.body)) {
        sawCaptcha = true;
        lastError = new Error('搜索服务返回了人机验证页面');
        continue;
      }
      const items = parseBingRssXml(res.body, cfg.maxResults);
      if (items.length > 0) {
        return { items };
      }
    } catch (error) {
      if (options.signal?.aborted) {
        throw error;
      }
      lastError = error;
    }
  }

  if (sawCaptcha) {
    throw new Error(
      'Bing 搜索返回了人机校验页，请通过 strli search set 切换为 searxng / tavily / serper / brave 后端。',
    );
  }
  if (lastError instanceof Error) {
    throw lastError;
  }
  return { items: [] };
}

async function searchSearxng(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ items: StrliWebSearchItem[] }> {
  if (!cfg.baseUrl) {
    throw new Error('SearXNG 搜索缺少服务地址，请配置 baseUrl 或 STRLI_SEARXNG_URL。');
  }
  const url = `${cfg.baseUrl}/search?format=json&q=${encodeURIComponent(query)}`;
  const data = await fetchJsonRecord(
    url,
    {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    },
    cfg.timeoutSeconds,
    options.signal,
    options.fetchImpl,
  );
  const rawResults = Array.isArray(data['results']) ? data['results'] : [];
  const items = normalizeItems(
    rawResults.filter(isRecord).map((entry) => ({
      title: entry['title'],
      url: entry['url'],
      snippet: entry['content'] ?? entry['snippet'],
    })),
    cfg.maxResults,
  );
  return { items };
}

async function searchTavily(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ answer?: string; items: StrliWebSearchItem[] }> {
  if (!cfg.apiKey) {
    throw new Error('Tavily 搜索缺少 API Key，请设置 TAVILY_API_KEY 或运行 strli search set --provider tavily。');
  }
  const data = await fetchJsonRecord(
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify({
        api_key: cfg.apiKey,
        query,
        max_results: cfg.maxResults,
        include_answer: true,
      }),
    },
    cfg.timeoutSeconds,
    options.signal,
    options.fetchImpl,
  );
  const answer =
    isString(data['answer']) && data['answer'].trim()
      ? data['answer'].trim()
      : undefined;
  const rawResults = Array.isArray(data['results']) ? data['results'] : [];
  const items = normalizeItems(
    rawResults.filter(isRecord).map((entry) => ({
      title: entry['title'],
      url: entry['url'],
      snippet: entry['content'],
    })),
    cfg.maxResults,
  );
  return { answer, items };
}

async function searchSerper(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ answer?: string; items: StrliWebSearchItem[] }> {
  if (!cfg.apiKey) {
    throw new Error('Serper 搜索缺少 API Key，请设置 SERPER_API_KEY 或运行 strli search set --provider serper。');
  }
  const data = await fetchJsonRecord(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': cfg.apiKey,
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify({ q: query, num: cfg.maxResults }),
    },
    cfg.timeoutSeconds,
    options.signal,
    options.fetchImpl,
  );
  let answer: string | undefined;
  if (isRecord(data['answerBox'])) {
    const boxAnswer = data['answerBox']['answer'] ?? data['answerBox']['snippet'];
    if (isString(boxAnswer) && boxAnswer.trim()) {
      answer = boxAnswer.trim();
    }
  }
  const rawOrganic = Array.isArray(data['organic']) ? data['organic'] : [];
  const items = normalizeItems(
    rawOrganic.filter(isRecord).map((entry) => ({
      title: entry['title'],
      url: entry['link'],
      snippet: entry['snippet'],
    })),
    cfg.maxResults,
  );
  return { answer, items };
}

async function searchBrave(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ items: StrliWebSearchItem[] }> {
  if (!cfg.apiKey) {
    throw new Error('Brave 搜索缺少 API Key，请设置 BRAVE_API_KEY 或运行 strli search set --provider brave。');
  }
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${cfg.maxResults}`;
  const data = await fetchJsonRecord(
    url,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': cfg.apiKey,
        'User-Agent': USER_AGENT,
      },
    },
    cfg.timeoutSeconds,
    options.signal,
    options.fetchImpl,
  );
  const web = isRecord(data['web']) ? data['web'] : {};
  const rawResults = Array.isArray(web['results']) ? web['results'] : [];
  const items = normalizeItems(
    rawResults.filter(isRecord).map((entry) => ({
      title: entry['title'],
      url: entry['url'],
      snippet: entry['description'],
    })),
    cfg.maxResults,
  );
  return { items };
}

async function searchGoogleCse(
  query: string,
  cfg: EffectiveStrliSearchConfig,
  options: ExecuteStrliWebSearchOptions,
): Promise<{ items: StrliWebSearchItem[] }> {
  if (!cfg.apiKey || !cfg.cx) {
    throw new Error(
      'Google Custom Search 需要同时提供 API Key 和 CX（GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX）。',
    );
  }
  const num = Math.min(10, Math.max(1, cfg.maxResults));
  const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(cfg.apiKey)}&cx=${encodeURIComponent(cfg.cx)}&q=${encodeURIComponent(query)}&num=${num}`;
  const data = await fetchJsonRecord(
    url,
    {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    },
    cfg.timeoutSeconds,
    options.signal,
    options.fetchImpl,
  );
  const rawItems = Array.isArray(data['items']) ? data['items'] : [];
  const items = normalizeItems(
    rawItems.filter(isRecord).map((entry) => ({
      title: entry['title'],
      url: entry['link'],
      snippet: entry['snippet'],
    })),
    cfg.maxResults,
  );
  return { items };
}

function formatSearchOutput(
  answer: string | undefined,
  items: StrliWebSearchItem[],
): string {
  const sections: string[] = [];
  if (answer) {
    sections.push(answer);
  }
  if (items.length > 0) {
    const entries = items.map((item, idx) => {
      const lines = [`[${idx + 1}] ${item.title}`, item.url];
      if (item.snippet) {
        lines.push(item.snippet);
      }
      return lines.join('\n');
    });
    sections.push(entries.join('\n\n'));
    const sourcesBlock = items
      .map((item, idx) => `[${idx + 1}] ${item.title} (${item.url})`)
      .join('\n');
    sections.push(`Sources:\n${sourcesBlock}`);
  }
  return sections.join('\n\n');
}

export async function executeStrliWebSearch(
  query: string,
  options: ExecuteStrliWebSearchOptions = {},
): Promise<StrliWebSearchResult> {
  const cfg = options.configOverride ?? resolveEffectiveStrliSearchConfig();
  let outcome: { answer?: string; items: StrliWebSearchItem[] };

  switch (cfg.provider) {
    case 'searxng':
      outcome = await searchSearxng(query, cfg, options);
      break;
    case 'tavily':
      outcome = await searchTavily(query, cfg, options);
      break;
    case 'serper':
      outcome = await searchSerper(query, cfg, options);
      break;
    case 'brave':
      outcome = await searchBrave(query, cfg, options);
      break;
    case 'google-cse':
      outcome = await searchGoogleCse(query, cfg, options);
      break;
    case 'bing':
    default:
      outcome = await searchBingRss(query, cfg, options);
      break;
  }

  const formattedText = formatSearchOutput(outcome.answer, outcome.items);
  const sources = outcome.items.map((item) => ({
    web: { uri: item.url, title: item.title },
  }));

  return {
    provider: cfg.provider,
    ...(outcome.answer ? { answer: outcome.answer } : {}),
    items: outcome.items,
    formattedText,
    sources,
  };
}
