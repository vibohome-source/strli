/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';

/**
 * The local model endpoint is discovered at runtime instead of being pinned to
 * a single port: strliOS ships llama.cpp on 8080 while other deployments use
 * Ollama, vLLM or LM Studio on different ports.
 */
export const STRLI_LOCAL_CANDIDATE_BASE_URLS = [
  'http://127.0.0.1:8080/v1',
  'http://127.0.0.1:11434/v1',
  'http://127.0.0.1:1234/v1',
  'http://127.0.0.1:8000/v1',
] as const;

export const STRLI_LOCAL_BASE_URL_ENV = 'STRLI_LOCAL_BASE_URL';

const DISCOVERY_TIMEOUT_MS = 1500;
const DISCOVERY_CONCURRENCY = 4;
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1'];

export interface StrliDiscoveredLocalEndpoint {
  baseUrl: string;
  models: string[];
}

/**
 * Normalizes a local endpoint. Only loopback HTTP(S) addresses are accepted so
 * an override can never redirect local traffic to a remote host.
 */
export function normalizeStrliLocalBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('本地模型服务地址必须是完整的 HTTP(S) URL。');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('本地模型服务地址不能包含账号、密码、查询参数或片段。');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!LOOPBACK_HOSTS.includes(host)) {
    throw new Error(
      '本地模型服务地址必须指向本机（localhost、127.0.0.1 或 ::1）。',
    );
  }
  url.pathname =
    url.pathname.replace(/\/chat\/completions\/?$/, '').replace(/\/+$/, '') ||
    '/v1';
  return url.toString().replace(/\/$/, '');
}

/** Reads the explicit override, ignoring blank or malformed values. */
export function readStrliLocalBaseUrlOverride(): string | undefined {
  const raw = process.env[STRLI_LOCAL_BASE_URL_ENV]?.trim();
  if (!raw) return undefined;
  try {
    return normalizeStrliLocalBaseUrl(raw);
  } catch {
    return undefined;
  }
}

/**
 * Returns the ordered candidate list: the explicit override first, then the
 * built-in candidates with duplicates removed.
 */
export function getStrliLocalCandidateBaseUrls(): string[] {
  const override = readStrliLocalBaseUrlOverride();
  const candidates = override
    ? [override, ...STRLI_LOCAL_CANDIDATE_BASE_URLS]
    : [...STRLI_LOCAL_CANDIDATE_BASE_URLS];
  return [...new Set(candidates)];
}

async function probeChatModels(baseUrl: string): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/models`, {
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return [];
    }
    const parsed = z
      .object({ data: z.array(z.unknown()) })
      .safeParse(await response.json());
    if (!parsed.success) {
      return [];
    }
    const models: string[] = [];
    for (const item of parsed.data.data) {
      if (
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        !('id' in item)
      ) {
        continue;
      }
      const id = item.id;
      if (typeof id !== 'string') continue;
      const trimmed = id.trim();
      if (!trimmed || models.includes(trimmed)) continue;
      models.push(trimmed);
    }
    return models;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Finds a local endpoint that actually serves a chat-capable model. Endpoints
 * that only expose embedding models are rejected so the agent never starts a
 * conversation against an unusable service.
 */
export async function discoverStrliLocalEndpoint(
  candidates: string[] = getStrliLocalCandidateBaseUrls(),
): Promise<StrliDiscoveredLocalEndpoint | undefined> {
  const queue = [...candidates];
  let result: StrliDiscoveredLocalEndpoint | undefined;

  const worker = async (): Promise<void> => {
    while (queue.length && !result) {
      const baseUrl = queue.shift()!;
      const models = await probeChatModels(baseUrl);
      if (models.length) result = { baseUrl, models };
    }
  };

  const workers = Array.from(
    { length: Math.min(DISCOVERY_CONCURRENCY, queue.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return result;
}
