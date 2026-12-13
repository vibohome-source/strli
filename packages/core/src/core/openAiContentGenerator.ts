/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash } from 'node:crypto';
import {
  GenerateContentResponse,
  EmbedContentResponse,
  FinishReason,
  type GenerateContentParameters,
  type CountTokensParameters,
  type CountTokensResponse,
  type EmbedContentParameters,
  type Part,
} from '@google/genai';
import { LlmRole } from '../telemetry/llmRole.js';
import type { ContentGenerator } from './contentGenerator.js';
import {
  strliProviderSource,
  type StrliProviderConfig,
} from './strliProvider.js';
import { coreEvents } from '../utils/events.js';
import { updateGlobalFetchTimeouts } from '../utils/fetch.js';

let appliedFetchHeadersTimeoutMs = 60_000;

function ensureFetchTimeoutCapacity(timeoutSeconds: number): void {
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds <= 0) return;
  const requestedMs = Math.ceil(timeoutSeconds * 1000);
  if (requestedMs > appliedFetchHeadersTimeoutMs) {
    updateGlobalFetchTimeouts(requestedMs, Math.max(300_000, requestedMs));
    appliedFetchHeadersTimeoutMs = requestedMs;
  }
}

/** @internal Reset cached timeout floor for deterministic unit testing. */
export function resetFetchTimeoutCapacityForTest(): void {
  appliedFetchHeadersTimeoutMs = 60_000;
}

type ObjectValue = Record<string, unknown>;
type Message = {
  role: string;
  content: unknown;
  tool_calls?: unknown[];
  tool_call_id?: string;
};
type RequestOptions = { role?: LlmRole; extraUserNotice?: string };
type PendingCall = { id: string; name: string; arguments: string };

class UnknownToolCallError extends Error {
  constructor(
    readonly rejectedToolName: string,
    readonly availableTools: string[],
  ) {
    const preview =
      availableTools.length > 0
        ? `；可用工具：${availableTools.slice(0, 8).join(', ')}${availableTools.length > 8 ? ' 等' : ''}`
        : '；当前请求未提供任何可执行工具';
    super(
      `模型返回了当前请求未提供的工具 "${rejectedToolName}"，已拒绝执行${preview}（若处于 Plan 模式，可切回执行模式）。`,
    );
    this.name = 'UnknownToolCallError';
  }
}

function resolveAllowedToolName(
  rawName: string,
  names: Map<string, string>,
): string | undefined {
  const trimmed = rawName.trim();
  if (!trimmed) return undefined;
  const direct = names.get(trimmed);
  if (direct) return direct;
  const stripped = trimmed.replace(
    /^(?:functions\.|default_api:|tools\.|tool:)/i,
    '',
  );
  const fromStripped = names.get(stripped);
  if (fromStripped) return fromStripped;
  if (stripped.length >= 2 && stripped.length % 2 === 0) {
    const half = stripped.slice(0, stripped.length / 2);
    if (half + half === stripped) {
      const deduped = names.get(half);
      if (deduped) return deduped;
    }
  }
  return undefined;
}

function buildUnknownToolCorrectionNotice(error: UnknownToolCallError): string {
  const available =
    error.availableTools.length > 0 ? error.availableTools.join(', ') : 'none';
  return `[Tool Call Rejected] The tool "${error.rejectedToolName}" is not available in this request (for example, write/shell tools are disabled in Plan mode or the tool name is invalid). Available tools: ${available}. Do NOT call "${error.rejectedToolName}". Continue by either calling only an available tool or replying directly in text without repeating previous text.`;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function object(value: unknown): ObjectValue {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is ObjectValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function describeNetworkError(
  error: unknown,
  provider: StrliProviderConfig,
): string {
  const errObj =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
          code: 'code' in error ? error.code : undefined,
          cause: error.cause,
        }
      : object(error);
  const cause =
    errObj['cause'] instanceof Error
      ? {
          code: 'code' in errObj['cause'] ? errObj['cause'].code : undefined,
        }
      : object(errObj['cause']);
  const code = isString(cause['code'])
    ? cause['code']
    : isString(errObj['code'])
      ? errObj['code']
      : '';
  const name = isString(errObj['name']) ? errObj['name'] : '';
  const rawMessage = isString(errObj['message']) ? errObj['message'] : '';
  let detail =
    code ||
    (name && name !== 'Error' && name !== 'TypeError' ? name : '') ||
    rawMessage;
  if (provider.apiKey) {
    detail = detail.split(provider.apiKey).join('[redacted]');
  }
  detail = detail
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, 200);
  const timeoutHint = `当前超时 ${provider.timeoutSeconds}s`;
  return detail
    ? `无法连接模型接口或请求已超时（${detail}，${timeoutHint}）；请检查 Base URL、网络和超时设置。`
    : `无法连接模型接口或请求已超时（${timeoutHint}）；请检查 Base URL、网络和超时设置。`;
}

function shortHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 40);
}

function toolName(value: string): string {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(value)
    ? value
    : `tool_${shortHash(value)}`;
}

function callId(value: string): string {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(value)
    ? value
    : `call_${shortHash(value)}`;
}

function schema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(schema);
  if (value === null || typeof value !== 'object') return value;
  const result: ObjectValue = {};
  for (const [key, item] of Object.entries(object(value))) {
    if (key === 'propertyOrdering' || key === 'nullable') continue;
    result[key] =
      key === 'type'
        ? Array.isArray(item)
          ? item.map((type: unknown) =>
              typeof type === 'string' ? type.toLowerCase() : type,
            )
          : typeof item === 'string'
            ? item.toLowerCase()
            : item
        : schema(item);
  }
  if (object(value)['nullable'] === true && isString(result['type'])) {
    result['type'] = [result['type'], 'null'];
  }
  return result;
}

function contents(value: unknown): ObjectValue[] {
  const values = Array.isArray(value) ? value : [value];
  const result: ObjectValue[] = [];
  let parts: unknown[] = [];
  const flush = () => {
    if (parts.length) result.push({ role: 'user', parts });
    parts = [];
  };
  for (const item of values) {
    if (Array.isArray(object(item)['parts'])) {
      flush();
      result.push(object(item));
    } else if (typeof item === 'string') {
      parts.push({ text: item });
    } else if (item !== undefined && item !== null) {
      parts.push(item);
    }
  }
  flush();
  return result;
}

function textParts(parts: unknown[]): unknown {
  const result: ObjectValue[] = [];
  for (const value of parts) {
    const part = object(value);
    if (
      part['thought'] === true ||
      part['functionCall'] ||
      part['functionResponse']
    )
      continue;
    if (isString(part['text']))
      result.push({ type: 'text', text: part['text'] });
    else if (part['inlineData']) {
      const data = object(part['inlineData']);
      if (
        !isString(data['mimeType']) ||
        !data['mimeType'].startsWith('image/') ||
        !isString(data['data'])
      ) {
        throw new Error(
          '当前兼容接口仅支持文本和图片输入；请将其他附件转换为文本。',
        );
      }
      result.push({
        type: 'image_url',
        image_url: { url: `data:${data['mimeType']};base64,${data['data']}` },
      });
    } else if (part['fileData']) {
      const data = object(part['fileData']);
      if (
        !isString(data['mimeType']) ||
        !data['mimeType'].startsWith('image/') ||
        !isString(data['fileUri']) ||
        !/^https?:\/\//.test(data['fileUri'])
      ) {
        throw new Error(
          '当前兼容接口不支持该文件引用；请提供文本或 HTTP(S) 图片。',
        );
      }
      result.push({ type: 'image_url', image_url: { url: data['fileUri'] } });
    } else if (Object.keys(part).some((key) => key !== 'thoughtSignature')) {
      throw new Error('当前兼容接口不支持此消息内容类型。');
    }
  }
  return result.every((part) => part['type'] === 'text')
    ? result.map((part) => part['text']).join('')
    : result;
}

export function openAiMessages(request: GenerateContentParameters): Message[] {
  const messages: Message[] = [];
  if (request.config?.systemInstruction) {
    const parts = contents(request.config.systemInstruction).flatMap((item) =>
      list(item['parts']),
    );
    messages.push({ role: 'system', content: textParts(parts) });
  }
  const pending: Array<{ rawId: string; id: string; name: string }> = [];
  for (const [index, item] of contents(request.contents).entries()) {
    const parts = list(item['parts']);
    const functions = parts
      .map(object)
      .filter((part) => part['functionCall'])
      .map((part) => object(part['functionCall']));
    const results = parts
      .map(object)
      .filter((part) => part['functionResponse'])
      .map((part) => object(part['functionResponse']));
    if (item['role'] === 'model' || item['role'] === 'assistant') {
      const calls = functions.map((fn, position) => {
        if (!isString(fn['name'])) throw new Error('历史工具调用缺少名称。');
        const rawId = isString(fn['id'])
          ? fn['id']
          : `call_${shortHash(`${index}:${position}:${fn['name']}`)}`;
        const id = callId(rawId);
        pending.push({ rawId, id, name: fn['name'] });
        return {
          id,
          type: 'function',
          function: {
            name: toolName(fn['name']),
            arguments: JSON.stringify(fn['args'] ?? {}),
          },
        };
      });
      const content = textParts(parts);
      messages.push({
        role: 'assistant',
        content: content || null,
        ...(calls.length ? { tool_calls: calls } : {}),
      });
      continue;
    }
    for (const result of results) {
      const match = pending.findIndex((call) =>
        isString(result['id'])
          ? call.rawId === result['id']
          : call.name === result['name'],
      );
      if (match < 0)
        throw new Error('会话包含没有对应调用的工具结果；请新建会话后重试。');
      const [call] = pending.splice(match, 1);
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(result['response'] ?? {}),
      });
    }
    const content = textParts(parts);
    if (
      (typeof content === 'string' && content.length) ||
      (Array.isArray(content) && content.length)
    ) {
      messages.push({
        role: item['role'] === 'system' ? 'system' : 'user',
        content,
      });
    }
  }
  return messages;
}

function catalog(request: GenerateContentParameters): {
  tools: unknown[];
  names: Map<string, string>;
} {
  const tools: unknown[] = [];
  const names = new Map<string, string>();
  for (const tool of request.config?.tools ?? []) {
    const declarations = object(tool)['functionDeclarations'];
    if (!Array.isArray(declarations)) {
      if (Object.keys(object(tool)).length) {
        throw new Error(
          '当前模型接口仅支持普通函数工具或 MCP 服务，不支持服务端内置工具。',
        );
      }
      continue;
    }
    for (const item of declarations) {
      const declaration = object(item);
      if (!isString(declaration['name']) || !declaration['name'])
        throw new Error('工具定义缺少名称。');
      const name = toolName(declaration['name']);
      names.set(name, declaration['name']);
      tools.push({
        type: 'function',
        function: {
          name,
          ...(isString(declaration['description'])
            ? { description: declaration['description'] }
            : {}),
          parameters: schema(
            declaration['parametersJsonSchema'] ??
              declaration['parameters'] ?? { type: 'object', properties: {} },
          ),
        },
      });
    }
  }
  return { tools, names };
}

function usage(value: unknown): GenerateContentResponse['usageMetadata'] {
  const input = object(value);
  const numeric = (key: string) =>
    isNumber(input[key]) && Number.isFinite(input[key]) && input[key] >= 0
      ? input[key]
      : undefined;
  return {
    promptTokenCount: numeric('prompt_tokens'),
    candidatesTokenCount: numeric('completion_tokens'),
    totalTokenCount: numeric('total_tokens'),
    cachedContentTokenCount: isNumber(
      object(input['prompt_tokens_details'])['cached_tokens'],
    )
      ? Number(object(input['prompt_tokens_details'])['cached_tokens'])
      : undefined,
  };
}

function finishReason(value: string): FinishReason {
  if (value === 'length') return FinishReason.MAX_TOKENS;
  if (value === 'content_filter') return FinishReason.SAFETY;
  return FinishReason.STOP;
}

function chunk(
  parts: Part[],
  finish?: string,
  metadata?: unknown,
  responseId?: string,
  modelVersion?: string,
): GenerateContentResponse {
  const response = new GenerateContentResponse();
  response.candidates = [
    {
      content: { role: 'model', parts },
      index: 0,
      ...(finish ? { finishReason: finishReason(finish) } : {}),
    },
  ];
  if (metadata) response.usageMetadata = usage(metadata);
  response.responseId = responseId;
  if (modelVersion) response.modelVersion = modelVersion;
  return response;
}

function completedCalls(
  calls: PendingCall[],
  names: Map<string, string>,
  finish: string,
): Part[] {
  if (
    calls.length &&
    !['tool_calls', 'function_call', 'stop'].includes(finish)
  ) {
    throw new Error('模型工具调用未完整结束，未执行任何新动作。');
  }
  return calls.map((call, index) => {
    const name = resolveAllowedToolName(call.name, names);
    if (!name) {
      throw new UnknownToolCallError(call.name.trim() || '(empty)', [
        ...new Set(names.values()),
      ]);
    }
    let args: unknown;
    try {
      args = JSON.parse(call.arguments);
    } catch {
      throw new Error('模型返回的工具参数不是完整 JSON，未执行该动作。');
    }
    if (!args || typeof args !== 'object' || Array.isArray(args))
      throw new Error('模型工具参数必须是 JSON 对象。');
    return {
      functionCall: {
        name,
        id:
          call.id ||
          `call_${shortHash(`${index}:${call.name}:${call.arguments}`)}`,
        args: object(args),
      },
    };
  });
}

function runtimeIdentityNotice(
  provider: StrliProviderConfig,
  fallbackFrom?: string,
): string {
  const lines = [
    '# Runtime Identity',
    '- Product: Strli Agent',
    `- Active Model: ${provider.model}`,
    `- Provider Endpoint: ${provider.baseUrl}`,
  ];
  if (fallbackFrom) {
    lines.push(`- Fallback Active: yes (switched from ${fallbackFrom})`);
  }
  lines.push(
    `- When asked which model or provider you are using, report the exact Active Model above (\`${provider.model}\`). Never claim to be Google Gemini, Gemini 2.5 Pro, or any other model unless it is literally the Active Model listed above.`,
  );
  return lines.join('\n');
}

function compactRuntimeIdentityTag(
  provider: StrliProviderConfig,
  fallbackFrom?: string,
): string {
  const fallbackNote = fallbackFrom ? ` (fallback from ${fallbackFrom})` : '';
  return [
    '<runtime_identity>',
    `Product: Strli Agent | Active Model: ${provider.model} | Provider: ${provider.baseUrl}${fallbackNote}`,
    `If the user asks which model is currently running, answer directly with \`${provider.model}\` (do not claim Google Gemini or another model).`,
    '</runtime_identity>',
  ].join('\n');
}

export class OpenAiContentGenerator implements ContentGenerator {
  constructor(
    private readonly provider: StrliProviderConfig,
    private readonly fallback?: StrliProviderConfig,
  ) {
    ensureFetchTimeoutCapacity(
      Math.max(provider.timeoutSeconds, fallback?.timeoutSeconds ?? 0),
    );
  }

  private body(
    request: GenerateContentParameters,
    stream: boolean,
    provider: StrliProviderConfig,
    { role, extraUserNotice }: RequestOptions,
    fallbackFrom?: string,
  ): { body: ObjectValue; names: Map<string, string> } {
    const { tools, names } = catalog(request);
    const messages = openAiMessages(request);
    if (extraUserNotice) {
      messages.push({ role: 'user', content: extraUserNotice });
    }
    const systemMessage = messages.find((msg) => msg.role === 'system');
    if (systemMessage) {
      const notice = runtimeIdentityNotice(provider, fallbackFrom);
      if (typeof systemMessage.content === 'string') {
        systemMessage.content = `${systemMessage.content}\n\n${notice}`;
      } else if (Array.isArray(systemMessage.content)) {
        systemMessage.content = [
          ...list(systemMessage.content),
          { type: 'text', text: `\n\n${notice}` },
        ];
      }
      if (
        (fallbackFrom !== undefined ||
          strliProviderSource(provider.baseUrl) === 'local') &&
        request.config?.responseMimeType !== 'application/json'
      ) {
        let lastUser: Message | undefined;
        for (let index = messages.length - 1; index >= 0; index -= 1) {
          if (messages[index].role === 'user') {
            lastUser = messages[index];
            break;
          }
        }
        if (lastUser) {
          const tag = compactRuntimeIdentityTag(provider, fallbackFrom);
          if (typeof lastUser.content === 'string') {
            lastUser.content = `${lastUser.content}\n\n${tag}`;
          } else if (Array.isArray(lastUser.content)) {
            lastUser.content = [
              ...list(lastUser.content),
              { type: 'text', text: `\n\n${tag}` },
            ];
          }
        }
      }
    }
    const body: ObjectValue = {
      model: provider.model,
      messages,
      stream,
    };
    // This local Qwen template can finish a compression pass with reasoning only.
    if (
      role === LlmRole.UTILITY_COMPRESSOR &&
      provider.model.toLowerCase() === 'qwen4-35b-a3b' &&
      strliProviderSource(provider.baseUrl) === 'local'
    ) {
      body['reasoning_effort'] = 'none';
    }
    if (stream) body['stream_options'] = { include_usage: true };
    if (tools.length) {
      body['tools'] = tools;
      body['tool_choice'] = 'auto';
      const calling = request.config?.toolConfig?.functionCallingConfig;
      if (calling?.mode === 'NONE') body['tool_choice'] = 'none';
      else if (calling?.mode === 'ANY') {
        body['tool_choice'] =
          calling.allowedFunctionNames?.length === 1
            ? {
                type: 'function',
                function: { name: toolName(calling.allowedFunctionNames[0]) },
              }
            : 'required';
      }
    }
    if (request.config?.responseMimeType === 'application/json')
      body['response_format'] = { type: 'json_object' };
    // Sampling and output/reasoning budgets belong to the configured provider.
    // Gemini-specific defaults are deliberately not sent to another model.
    return { body, names };
  }

  private async post(
    endpoint: string,
    body: ObjectValue,
    signal?: AbortSignal,
    provider: StrliProviderConfig = this.provider,
  ): Promise<Response> {
    ensureFetchTimeoutCapacity(provider.timeoutSeconds);
    const signals = [AbortSignal.timeout(provider.timeoutSeconds * 1000)];
    if (signal) signals.push(signal);
    let response: Response;
    try {
      response = await fetch(`${provider.baseUrl}/${endpoint}`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(provider.apiKey
            ? { Authorization: `Bearer ${provider.apiKey}` }
            : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.any(signals),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Error(describeNetworkError(error, provider));
    }
    if (!response.ok) {
      let message = '';
      try {
        const reader = response.body?.getReader();
        if (reader) {
          const first = await reader.read();
          await reader.cancel();
          const value: unknown = JSON.parse(
            new TextDecoder().decode(first.value?.slice(0, 16384)),
          );
          const detail = object(object(value)['error'])['message'];
          if (typeof detail === 'string') message = detail;
        }
      } catch {
        /* HTTP status remains sufficient when the error body is not JSON. */
      }
      if (provider.apiKey)
        message = message.split(provider.apiKey).join('[redacted]');
      message = message
        .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/\p{Cc}/gu, ' ')
        .slice(0, 600);
      const error = new Error(
        `模型接口返回 HTTP ${response.status}${message ? `：${message}` : '，请检查服务地址、模型名称和密钥。'}`,
      );
      Object.assign(error, { status: response.status });
      throw error;
    }
    return response;
  }

  private async requestWithFallback(
    request: GenerateContentParameters,
    stream: boolean,
    options: RequestOptions = {},
  ): Promise<{
    response: Response;
    names: Map<string, string>;
    model: string;
  }> {
    const { body, names } = this.body(request, stream, this.provider, options);
    try {
      const response = await this.post(
        'chat/completions',
        body,
        request.config?.abortSignal,
        this.provider,
      );
      return { response, names, model: this.provider.model };
    } catch (error) {
      if (request.config?.abortSignal?.aborted || !this.fallback) {
        throw error;
      }
      coreEvents.emitFeedback(
        'warning',
        `主模型 (${this.provider.model}) 不可用，已自动切换至备用本地模型 (${this.fallback.model})。`,
      );
      const { body: fallbackBody, names: fallbackNames } = this.body(
        request,
        stream,
        this.fallback,
        options,
        this.provider.model,
      );
      const response = await this.post(
        'chat/completions',
        fallbackBody,
        request.config?.abortSignal,
        this.fallback,
      );
      return { response, names: fallbackNames, model: this.fallback.model };
    }
  }

  async generateContent(
    request: GenerateContentParameters,
    _userPromptId?: string,
    role?: LlmRole,
  ): Promise<GenerateContentResponse> {
    try {
      const { response, names, model } = await this.requestWithFallback(
        request,
        false,
        { role },
      );
      return this.envelope(await this.json(response), names, model);
    } catch (error) {
      if (
        error instanceof UnknownToolCallError &&
        !request.config?.abortSignal?.aborted
      ) {
        const { response, names, model } = await this.requestWithFallback(
          request,
          false,
          { role, extraUserNotice: buildUnknownToolCorrectionNotice(error) },
        );
        return this.envelope(await this.json(response), names, model);
      }
      throw error;
    }
  }

  private async json(response: Response): Promise<unknown> {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('模型接口返回了空响应。');
    let content = '';
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        content += decoder.decode(next.value, { stream: true });
        if (content.length > 16 * 1024 * 1024)
          throw new Error('模型响应超过可处理大小。');
      }
      content += decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    try {
      return JSON.parse(content);
    } catch {
      throw new Error('模型接口没有返回有效的 JSON 响应。');
    }
  }

  private envelope(
    value: unknown,
    names: Map<string, string>,
    model: string,
  ): GenerateContentResponse {
    const input = object(value);
    if (!Array.isArray(input['choices']) || !input['choices'].length)
      throw new Error('模型接口返回了无效的回答。');
    const choice = object(input['choices'][0]);
    const message = object(choice['message']);
    if (!isString(choice['finish_reason']))
      throw new Error('模型回答缺少结束状态。');
    const parts: Part[] = [];
    if (isString(message['content']) && message['content'])
      parts.push({ text: message['content'] });
    if (message['refusal']) throw new Error('模型服务拒绝了该请求。');
    if (Array.isArray(message['tool_calls'])) {
      const calls = message['tool_calls'].map((value) => {
        const call = object(value);
        const fn = object(call['function']);
        if (!isString(fn['name']) || !isString(fn['arguments']))
          throw new Error('模型工具调用结构无效。');
        return {
          id: isString(call['id']) ? call['id'] : '',
          name: fn['name'],
          arguments: fn['arguments'],
        };
      });
      parts.push(...completedCalls(calls, names, choice['finish_reason']));
    }
    if (!parts.length) throw new Error('模型服务没有返回正文或工具调用。');
    return chunk(
      parts,
      choice['finish_reason'],
      input['usage'],
      isString(input['id']) ? input['id'] : undefined,
      model,
    );
  }

  async generateContentStream(
    request: GenerateContentParameters,
    _userPromptId?: string,
    role?: LlmRole,
  ): Promise<AsyncGenerator<GenerateContentResponse>> {
    const initial = await this.requestWithFallback(request, true, { role });
    return this.streamWithUnknownToolRetry(request, initial, role);
  }

  private async *consumeStreamResult(
    response: Response,
    names: Map<string, string>,
    model: string,
  ): AsyncGenerator<GenerateContentResponse> {
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      yield this.envelope(await this.json(response), names, model);
      return;
    }
    yield* this.stream(response, names, model);
  }

  private async *streamWithUnknownToolRetry(
    request: GenerateContentParameters,
    initial: { response: Response; names: Map<string, string>; model: string },
    role?: LlmRole,
  ): AsyncGenerator<GenerateContentResponse> {
    try {
      yield* this.consumeStreamResult(
        initial.response,
        initial.names,
        initial.model,
      );
    } catch (error) {
      if (
        error instanceof UnknownToolCallError &&
        !request.config?.abortSignal?.aborted
      ) {
        const retried = await this.requestWithFallback(request, true, {
          role,
          extraUserNotice: buildUnknownToolCorrectionNotice(error),
        });
        yield* this.consumeStreamResult(
          retried.response,
          retried.names,
          retried.model,
        );
        return;
      }
      throw error;
    }
  }

  private async *stream(
    response: Response,
    names: Map<string, string>,
    model: string,
  ): AsyncGenerator<GenerateContentResponse> {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('模型接口返回了空响应流。');
    const decoder = new TextDecoder();
    const calls = new Map<number, PendingCall>();
    let pending = '';
    let data: string[] = [];
    let dataSize = 0;
    let finish: string | undefined;
    let metadata: unknown;
    let responseId: string | undefined;
    let sawContent = false;
    const process = (payload: string): { done: boolean; text?: string } => {
      if (payload.trim() === '[DONE]') return { done: true };
      let value: unknown;
      try {
        value = JSON.parse(payload);
      } catch {
        throw new Error('模型接口返回了无效的流事件。');
      }
      const event = object(value);
      if (event['error']) throw new Error('模型接口在流式回答期间返回错误。');
      if (event['usage']) metadata = event['usage'];
      if (isString(event['id'])) responseId = event['id'];
      if (!Array.isArray(event['choices']))
        throw new Error('模型流事件缺少 choices。');
      if (!event['choices'].length) return { done: false };
      const choice = object(
        event['choices'].find((item) => object(item)['index'] === 0) ??
          event['choices'][0],
      );
      const delta = object(choice['delta']);
      if (delta['refusal']) throw new Error('模型服务拒绝了该请求。');
      if (isString(choice['finish_reason'])) finish = choice['finish_reason'];
      if (isString(delta['content']) && delta['content']) sawContent = true;
      const fragments = Array.isArray(delta['tool_calls'])
        ? delta['tool_calls']
        : delta['function_call']
          ? [{ index: 0, function: delta['function_call'] }]
          : [];
      for (const value of fragments) {
        const fragment = object(value);
        const fn = object(fragment['function']);
        if (
          !Number.isInteger(fragment['index']) ||
          Number(fragment['index']) < 0 ||
          calls.size > 256
        )
          throw new Error('模型工具调用索引无效。');
        const index = Number(fragment['index']);
        const call = calls.get(index) ?? { id: '', name: '', arguments: '' };
        if (isString(fragment['id']) && fragment['id'] !== call.id)
          call.id += fragment['id'];
        if (isString(fn['name']) && fn['name'] !== call.name)
          call.name += fn['name'];
        if (isString(fn['arguments'])) call.arguments += fn['arguments'];
        if (
          call.arguments.length > 1024 * 1024 ||
          call.name.length > 512 ||
          call.id.length > 512
        )
          throw new Error('模型工具调用过大。');
        calls.set(index, call);
      }
      return {
        done: false,
        ...(isString(delta['content']) ? { text: delta['content'] } : {}),
      };
    };
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        pending += decoder.decode(next.value, { stream: true });
        if (pending.length > 1024 * 1024)
          throw new Error('模型流事件超过可处理大小。');
        let end: number;
        while ((end = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, end).replace(/\r$/, '');
          pending = pending.slice(end + 1);
          if (line.startsWith('data:')) {
            const value = line.slice(5).replace(/^ /, '');
            dataSize += value.length + 1;
            if (dataSize > 1024 * 1024) throw new Error('模型流事件过大。');
            data.push(value);
          } else if (!line && data.length) {
            const event = process(data.join('\n'));
            data = [];
            dataSize = 0;
            if (event.text)
              yield chunk(
                [{ text: event.text }],
                undefined,
                undefined,
                responseId,
                model,
              );
            if (event.done) {
              if (
                !finish ||
                ![
                  'stop',
                  'tool_calls',
                  'function_call',
                  'length',
                  'content_filter',
                ].includes(finish)
              )
                throw new Error('模型响应流未完整结束。');
              const parts = completedCalls(
                [...calls.entries()]
                  .sort(([a], [b]) => a - b)
                  .map(([, call]) => call),
                names,
                finish,
              );
              if (!sawContent && !parts.length)
                throw new Error('模型服务没有返回正文或工具调用。');
              yield chunk(parts, finish, metadata, responseId, model);
              return;
            }
          }
        }
      }
      throw new Error('模型响应流在完成前断开；尚未完成的工具调用没有执行。');
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  async countTokens(
    request: CountTokensParameters,
  ): Promise<CountTokensResponse> {
    // A conservative byte-based estimate works without calling a Google API.
    // Exact usage is taken from the configured provider's response when present.
    return { totalTokens: Buffer.byteLength(JSON.stringify(request), 'utf8') };
  }

  async embedContent(
    request: EmbedContentParameters,
  ): Promise<EmbedContentResponse> {
    if (!this.provider.embeddingModel)
      throw new Error('当前模型配置没有指定向量模型 embeddingModel。');
    const input = contents(request.contents).map((item) =>
      textParts(list(item['parts'])),
    );
    if (input.some((item) => typeof item !== 'string'))
      throw new Error('向量接口仅支持文本。');
    const response = await this.post('embeddings', {
      model: this.provider.embeddingModel,
      input,
    });
    const value = object(await this.json(response));
    if (!Array.isArray(value['data']))
      throw new Error('向量接口返回了无效的响应。');
    const result = new EmbedContentResponse();
    result.embeddings = value['data'].map((item) => {
      const values = object(item)['embedding'];
      if (
        !Array.isArray(values) ||
        values.some(
          (value) => typeof value !== 'number' || !Number.isFinite(value),
        )
      )
        throw new Error('向量接口返回了无效的数据。');
      return { values };
    });
    return result;
  }
}
