/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { homedir } from '../utils/paths.js';
import {
  discoverStrliLocalEndpoint,
  readStrliLocalBaseUrlOverride,
} from './strliLocalDiscovery.js';

export interface StrliProviderConfig {
  version: 1;
  baseUrl: string;
  model: string;
  apiKey: string;
  contextWindow: number;
  timeoutSeconds: number;
  embeddingModel?: string;
}

export const STRLI_LOCAL_BASE_URL = 'http://127.0.0.1:11434/v1';
export const STRLI_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const STRLI_NVIDIA_DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

export const STRLI_PROVIDER_DEFAULTS = {
  baseUrl: STRLI_NVIDIA_BASE_URL,
  model: '',
  contextWindow: 131072,
  timeoutSeconds: 180,
} as const;

export type StrliProviderSource = 'local' | 'nvidia' | 'custom';

function resolveSystemNvidiaApiKey(): string {
  const raw = process.env['NVIDIA_API_KEY']?.trim() ?? '';
  if (!raw || raw.length > 16384 || /[^\x21-\x7e]/.test(raw)) {
    return '';
  }
  return raw;
}

function withSystemNvidiaKey(config: StrliProviderConfig): StrliProviderConfig {
  if (config.baseUrl === STRLI_NVIDIA_BASE_URL && !config.apiKey) {
    const envKey = resolveSystemNvidiaApiKey();
    if (envKey) {
      return { ...config, apiKey: envKey };
    }
  }
  return config;
}

export function strliProviderSource(baseUrl: string): StrliProviderSource {
  const normalized = normalizeStrliBaseUrl(baseUrl);
  if (normalized === STRLI_NVIDIA_BASE_URL) return 'nvidia';
  const host = new URL(normalized).hostname.replace(/^\[|\]$/g, '');
  return ['localhost', '127.0.0.1', '::1'].includes(host) ? 'local' : 'custom';
}

export function isStrliDistribution(): boolean {
  return process.env['STRLI_AGENT_DISTRIBUTION'] === '1';
}

export function getStrliProviderPath(): string {
  const directory =
    process.env['STRLI_CONFIG_DIR'] ||
    (process.env['STRLI_HOME'] || process.env['GEMINI_CLI_HOME']
      ? path.join(homedir(), '.config', 'strli')
      : path.join(
          process.env['XDG_CONFIG_HOME'] || path.join(homedir(), '.config'),
          'strli',
        ));
  return path.join(directory, 'model.json');
}

export function normalizeStrliBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('模型服务地址必须是完整的 HTTP(S) URL。');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('模型服务地址不能包含账号、密码、查询参数或片段。');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    url.protocol === 'http:' &&
    !['localhost', '127.0.0.1', '::1'].includes(host)
  ) {
    throw new Error('远程模型服务请使用 HTTPS；本机服务可以使用 HTTP。');
  }
  url.pathname =
    url.pathname.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '') ||
    '/v1';
  return url.toString().replace(/\/$/, '');
}

export function validateStrliProviderConfig(
  value: unknown,
): StrliProviderConfig {
  if (!isRecord(value)) {
    throw new Error('模型配置必须是 JSON 对象。');
  }
  const input = value;
  if (input['version'] !== undefined && input['version'] !== 1) {
    throw new Error('不支持这个模型配置文件版本。');
  }
  if (!isString(input['baseUrl'])) throw new Error('请填写模型服务地址。');
  if (
    !isString(input['model']) ||
    !input['model'].trim() ||
    input['model'].length > 256 ||
    /\p{Cc}/u.test(input['model'])
  ) {
    throw new Error('请填写有效的模型名称。');
  }
  const apiKey = input['apiKey'] ?? '';
  if (
    typeof apiKey !== 'string' ||
    apiKey.length > 16384 ||
    /[^\x21-\x7e]/.test(apiKey)
  ) {
    throw new Error('API Key 只能包含可打印的非空白 ASCII 字符。');
  }
  const contextWindow =
    input['contextWindow'] ?? STRLI_PROVIDER_DEFAULTS.contextWindow;
  const timeoutSeconds =
    input['timeoutSeconds'] ?? STRLI_PROVIDER_DEFAULTS.timeoutSeconds;
  if (
    !Number.isInteger(contextWindow) ||
    Number(contextWindow) < 1024 ||
    Number(contextWindow) > 4000000
  ) {
    throw new Error('上下文窗口必须是 1024 到 4000000 之间的整数。');
  }
  if (
    typeof timeoutSeconds !== 'number' ||
    !Number.isFinite(timeoutSeconds) ||
    timeoutSeconds < 1 ||
    timeoutSeconds > 3600
  ) {
    throw new Error('请求超时必须是 1 到 3600 秒之间的数字。');
  }
  if (
    input['embeddingModel'] !== undefined &&
    (!isString(input['embeddingModel']) ||
      !input['embeddingModel'].trim() ||
      /\p{Cc}/u.test(input['embeddingModel']))
  ) {
    throw new Error('向量模型名称无效。');
  }
  return {
    version: 1,
    baseUrl: normalizeStrliBaseUrl(input['baseUrl']),
    model: input['model'].trim(),
    apiKey,
    contextWindow: Number(contextWindow),
    timeoutSeconds,
    ...(isString(input['embeddingModel'])
      ? { embeddingModel: input['embeddingModel'].trim() }
      : {}),
  };
}

export function loadStrliProviderConfig(
  required = true,
): StrliProviderConfig | undefined {
  const value = readProviderDocument(required);
  return value === undefined
    ? undefined
    : withSystemNvidiaKey(validateStrliProviderConfig(value));
}

function readProviderDocument(required: boolean): unknown {
  const filename = getStrliProviderPath();
  let info: fs.Stats;
  try {
    info = fs.lstatSync(filename);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
      throw error;
    if (!required) return undefined;
    throw new Error(
      '尚未配置模型。运行 strli，或使用 strli config set 配置服务地址、模型和密钥。',
    );
  }
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    (process.getuid && info.uid !== process.getuid()) ||
    (info.mode & 0o077) !== 0
  ) {
    throw new Error('模型配置必须是当前用户拥有的普通文件，权限必须为 0600。');
  }
  if (info.size > 262144) throw new Error('模型配置文件过大。');
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(filename, 'utf8'));
  } catch {
    throw new Error('模型配置文件不是有效的 JSON；请重新配置模型。');
  }
  return value;
}

function providerProfiles(value: unknown): StrliProviderConfig[] {
  if (!isRecord(value)) return [];
  const saved = value['savedProviders'];
  const profiles: unknown[] = Array.isArray(saved) ? saved.slice(0, 7) : [];
  return [value, ...profiles].map(validateStrliProviderConfig);
}

/** Credentials are only restored for the explicitly selected, complete URL. */
export function loadStrliProviderConfigForEndpoint(
  baseUrl: string,
): StrliProviderConfig | undefined {
  const normalized = normalizeStrliBaseUrl(baseUrl);
  const found = providerProfiles(readProviderDocument(false)).find(
    (profile) => profile.baseUrl === normalized,
  );
  return found ? withSystemNvidiaKey(found) : undefined;
}

export function getStrliProviderPreset(
  source: 'local' | 'nvidia',
): StrliProviderConfig {
  const saved = providerProfiles(readProviderDocument(false)).find(
    (profile) => strliProviderSource(profile.baseUrl) === source,
  );
  if (saved) {
    return withSystemNvidiaKey(saved);
  }
  if (source === 'nvidia') {
    return withSystemNvidiaKey({
      version: 1,
      ...STRLI_PROVIDER_DEFAULTS,
      baseUrl: STRLI_NVIDIA_BASE_URL,
      model: STRLI_NVIDIA_DEFAULT_MODEL,
      apiKey: '',
    });
  }
  return {
    version: 1,
    ...STRLI_PROVIDER_DEFAULTS,
    baseUrl: readStrliLocalBaseUrlOverride() ?? STRLI_LOCAL_BASE_URL,
    model: '',
    apiKey: '',
  };
}

/**
 * Resolves the local provider preset at runtime. A saved local profile wins,
 * then an explicit STRLI_LOCAL_BASE_URL override, then a runtime probe that
 * finds a local endpoint actually serving chat models. Unlike the synchronous
 * preset this never pins a single port, so llama.cpp, Ollama, vLLM and LM
 * Studio deployments are all supported.
 */
export async function resolveStrliLocalProviderPreset(): Promise<StrliProviderConfig> {
  const saved = providerProfiles(readProviderDocument(false)).find(
    (profile) => strliProviderSource(profile.baseUrl) === 'local',
  );
  if (saved) {
    return withSystemNvidiaKey(saved);
  }
  const override = readStrliLocalBaseUrlOverride();
  const discovered = override
    ? undefined
    : await discoverStrliLocalEndpoint();
  const baseUrl = override ?? discovered?.baseUrl ?? STRLI_LOCAL_BASE_URL;
  return {
    version: 1,
    ...STRLI_PROVIDER_DEFAULTS,
    baseUrl,
    model: '',
    apiKey: '',
  };
}

export function loadStrliFallbackProviderConfig(
  primary?: StrliProviderConfig,
): StrliProviderConfig | undefined {
  let profiles: StrliProviderConfig[] = [];
  try {
    profiles = providerProfiles(readProviderDocument(false));
  } catch {
    return undefined;
  }
  const active = primary ?? profiles[0];
  if (!active || strliProviderSource(active.baseUrl) === 'local') {
    return undefined;
  }
  return profiles.find(
    (profile) =>
      profile.baseUrl !== active.baseUrl &&
      strliProviderSource(profile.baseUrl) === 'local' &&
      Boolean(profile.model.trim()),
  );
}

export function saveStrliProviderConfig(value: unknown): StrliProviderConfig {
  const config = validateStrliProviderConfig(value);
  let previous: StrliProviderConfig[] = [];
  try {
    previous = providerProfiles(readProviderDocument(false));
  } catch {
    // The configuration form can replace a damaged file, without recovering
    // any credentials from an invalid or insecure document.
  }
  const savedProviders = previous
    .filter(
      (profile, index) =>
        profile.baseUrl !== config.baseUrl &&
        previous.findIndex((other) => other.baseUrl === profile.baseUrl) ===
          index,
    )
    .slice(0, 7);
  const filename = getStrliProviderPath();
  const directory = path.dirname(filename);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = fs.lstatSync(directory);
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (process.getuid && info.uid !== process.getuid())
  ) {
    throw new Error('模型配置目录必须归当前用户所有，不能是符号链接。');
  }
  fs.chmodSync(directory, 0o700);
  const temporary = path.join(directory, `.model-${randomUUID()}.tmp`);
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
      const document = {
        ...config,
        ...(savedProviders.length ? { savedProviders } : {}),
      };
      const serialized = JSON.stringify(document, null, 2) + '\n';
      if (Buffer.byteLength(serialized) > 262144)
        throw new Error('模型配置文件过大。');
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

export function clearStrliProviderConfig(): void {
  fs.rmSync(getStrliProviderPath(), { force: true });
}

export function describeStrliProviderConfig(
  config: StrliProviderConfig,
): Omit<StrliProviderConfig, 'apiKey'> & { apiKeyConfigured: boolean } {
  const { apiKey, ...metadata } = config;
  return { ...metadata, apiKeyConfigured: Boolean(apiKey) };
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}
