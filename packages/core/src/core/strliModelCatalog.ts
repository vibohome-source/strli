/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { normalizeStrliBaseUrl } from './strliProvider.js';

export interface StrliAvailableModel {
  id: string;
  ownedBy?: string;
  contextWindow?: number;
}

export interface StrliModelCatalog {
  baseUrl: string;
  models: StrliAvailableModel[];
  excludedCount: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonChatModel(value: Record<string, unknown>): boolean {
  const capabilities = value['capabilities'];
  if (Array.isArray(capabilities)) {
    if (
      capabilities.some((item: unknown) =>
        ['chat', 'completion', 'text-generation', 'tools'].includes(
          String(item),
        ),
      )
    )
      return false;
    if (
      capabilities.some((item: unknown) =>
        [
          'embedding',
          'embeddings',
          'rerank',
          'image-generation',
          'audio',
        ].includes(String(item)),
      )
    )
      return true;
  }
  return (
    /(?:embed|rerank|reward|safety|guard|gliner|stable-diffusion|\bflux\b|\btts\b|\basr\b)/i.test(
      String(value['id']),
    ) ||
    ['embedding', 'reranker', 'image-generation', 'audio'].includes(
      String(value['type']),
    )
  );
}

async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('模型列表响应为空。');
  const decoder = new TextDecoder();
  let content = '';
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 3 * 1024 * 1024) throw new Error('模型列表响应过大。');
      content += decoder.decode(part.value, { stream: true });
    }
    content += decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  try {
    return JSON.parse(content);
  } catch {
    throw new Error('服务没有返回有效的模型列表 JSON。');
  }
}

export async function fetchStrliModels(
  provider: { baseUrl: string; apiKey?: string },
  signal?: AbortSignal,
): Promise<StrliModelCatalog> {
  const baseUrl = normalizeStrliBaseUrl(provider.baseUrl);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/models`, {
      headers: provider.apiKey
        ? { Authorization: `Bearer ${provider.apiKey}` }
        : {},
      redirect: 'error',
      signal: AbortSignal.any([
        AbortSignal.timeout(12000),
        ...(signal ? [signal] : []),
      ]),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      '无法连接模型列表接口。检查服务地址或启动本地模型服务后重试。',
    );
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      `读取模型列表失败：HTTP ${response.status}。检查该服务的密钥和访问权限。`,
    );
  }
  const value = await readJson(response);
  if (!record(value) || !Array.isArray(value['data']))
    throw new Error('服务没有返回 OpenAI 兼容的模型列表 data 数组。');
  const models: StrliAvailableModel[] = [];
  const seen = new Set<string>();
  let excludedCount = 0;
  for (const item of value['data']) {
    if (
      !record(item) ||
      !isString(item['id']) ||
      !item['id'].trim() ||
      item['id'].length > 256 ||
      /\p{Cc}/u.test(item['id'])
    )
      continue;
    if (isNonChatModel(item)) {
      excludedCount++;
      continue;
    }
    const id = item['id'].trim();
    if (provider.apiKey && id.includes(provider.apiKey)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const context =
      item['context_window'] ?? item['context_length'] ?? item['max_model_len'];
    models.push({
      id,
      ...(isString(item['owned_by']) &&
      !/\p{Cc}/u.test(item['owned_by']) &&
      (!provider.apiKey || !item['owned_by'].includes(provider.apiKey))
        ? { ownedBy: item['owned_by'] }
        : {}),
      ...(isNumber(context) &&
      Number.isInteger(context) &&
      context >= 1024 &&
      context <= 4000000
        ? { contextWindow: context }
        : {}),
    });
  }
  return {
    baseUrl,
    models: models.sort((a, b) => a.id.localeCompare(b.id)),
    excludedCount,
  };
}
