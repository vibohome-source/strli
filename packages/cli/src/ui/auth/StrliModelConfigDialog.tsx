/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useReducer, useState } from 'react';
import { Box, Text } from 'ink';
import {
  AuthType,
  STRLI_LOCAL_BASE_URL,
  fetchStrliModels,
  getStrliProviderPreset,
  loadStrliFallbackProviderConfig,
  loadStrliProviderConfig,
  loadStrliProviderConfigForEndpoint,
  normalizeStrliBaseUrl,
  saveStrliProviderConfig,
  strliProviderSource,
  type Config,
  type StrliAvailableModel,
  type StrliProviderConfig,
} from '@google/gemini-cli-core';
import { SettingScope, type LoadedSettings } from '../../config/settings.js';
import { AuthState } from '../types.js';
import { theme } from '../semantic-colors.js';
import { useUIState } from '../contexts/UIStateContext.js';
import { TextInput } from '../components/shared/TextInput.js';
import { useTextBuffer } from '../components/shared/text-buffer.js';
import { RadioButtonSelect } from '../components/shared/RadioButtonSelect.js';
import {
  SearchableList,
  type GenericListItem,
} from '../components/shared/SearchableList.js';
import { useSearchBuffer } from '../hooks/useSearchBuffer.js';
import { useKeypress } from '../hooks/useKeypress.js';
import { useKeyMatchers } from '../hooks/useKeyMatchers.js';
import { Command } from '../key/keyMatchers.js';

interface Props {
  config: Config;
  settings: LoadedSettings;
  setAuthState: (state: AuthState) => void;
  onAuthError: (error: string | null) => void;
}

type Phase =
  | 'catalog'
  | 'sources'
  | 'url'
  | 'model'
  | 'context'
  | 'timeout'
  | 'key'
  | 'catalogKey';
interface Draft {
  phase: Phase;
  provider: StrliProviderConfig;
  models: StrliAvailableModel[];
  excludedCount: number;
  loading: boolean;
  revision: number;
  error: string | null;
  warning: string | null;
  confirmEmptyKey: boolean;
  contextReturnPhase: 'catalog' | 'model';
  keyReturnPhase: 'catalog' | 'context';
}

type Action =
  | { type: 'phase'; phase: Phase }
  | { type: 'enterContext'; returnPhase: 'catalog' | 'model' }
  | { type: 'provider'; provider: StrliProviderConfig }
  | { type: 'manualModel'; modelId: string }
  | {
      type: 'needKey';
      provider: StrliProviderConfig;
      returnPhase: 'catalog' | 'context';
    }
  | { type: 'contextOnly'; value: number }
  | { type: 'timeoutOnly'; value: number }
  | { type: 'credentials'; value: string }
  | { type: 'loaded'; models: StrliAvailableModel[]; excludedCount: number }
  | { type: 'loading' }
  | { type: 'refresh' }
  | { type: 'warning'; value: string }
  | { type: 'error'; value: string };

function reducer(state: Draft, action: Action): Draft {
  switch (action.type) {
    case 'credentials':
      return {
        ...state,
        provider: { ...state.provider, apiKey: action.value },
        phase: 'catalog',
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'phase':
      return {
        ...state,
        phase: action.phase,
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'enterContext':
      return {
        ...state,
        phase: 'context',
        contextReturnPhase: action.returnPhase,
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'provider':
      return {
        ...state,
        provider: action.provider,
        phase: 'catalog',
        models: [],
        loading: true,
        error: null,
        warning: null,
        confirmEmptyKey: false,
        revision: state.revision + 1,
      };
    case 'manualModel':
      return {
        ...state,
        provider: { ...state.provider, model: action.modelId },
        phase: 'context',
        contextReturnPhase: 'model',
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'needKey':
      return {
        ...state,
        provider: action.provider,
        phase: 'key',
        keyReturnPhase: action.returnPhase,
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'contextOnly':
      return {
        ...state,
        provider: { ...state.provider, contextWindow: action.value },
        phase: 'catalog',
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'timeoutOnly':
      return {
        ...state,
        provider: { ...state.provider, timeoutSeconds: action.value },
        phase: 'catalog',
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'loading':
      return {
        ...state,
        loading: true,
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'loaded':
      return {
        ...state,
        models: action.models,
        excludedCount: action.excludedCount,
        loading: false,
        error: null,
        warning: null,
        confirmEmptyKey: false,
      };
    case 'refresh':
      return {
        ...state,
        loading: true,
        error: null,
        warning: null,
        confirmEmptyKey: false,
        revision: state.revision + 1,
      };
    case 'warning':
      return {
        ...state,
        loading: false,
        error: null,
        warning: action.value,
        confirmEmptyKey: true,
      };
    case 'error':
      return {
        ...state,
        loading: false,
        error: action.value,
        warning: null,
        confirmEmptyKey: false,
      };
    default:
      return state;
  }
}

function ModelField({
  value,
  secret = false,
  placeholder,
  onSubmit,
  onCancel,
}: {
  value: string;
  secret?: boolean;
  placeholder: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const { terminalWidth } = useUIState();
  const buffer = useTextBuffer({
    initialText: value,
    initialCursorOffset: value.length,
    viewport: { width: Math.max(8, terminalWidth - 12), height: 4 },
    singleLine: true,
    inputFilter: (text) => text.replace(/[\r\n]/g, ''),
  });
  return (
    <TextInput
      buffer={buffer}
      mask={secret ? '*' : undefined}
      placeholder={placeholder}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function useModelSearch({ items }: { items: GenericListItem[] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchBuffer = useSearchBuffer({ onChange: setSearchQuery });
  const query = searchQuery.trim().toLocaleLowerCase();
  const filteredItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item['action'] || item.label.toLocaleLowerCase().includes(query),
      ),
    [items, query],
  );
  return {
    filteredItems,
    searchBuffer,
    searchQuery,
    setSearchQuery,
    maxLabelWidth: 0,
  };
}

export function StrliModelConfigDialog({
  config,
  settings,
  setAuthState,
  onAuthError,
}: Props) {
  const { terminalHeight } = useUIState();
  const keyMatchers = useKeyMatchers();
  const [initial] = useState(() => {
    try {
      return { provider: loadStrliProviderConfig(false), error: null };
    } catch (error) {
      return {
        provider: undefined,
        error: error instanceof Error ? error.message : '无法读取模型配置。',
      };
    }
  });
  const [draft, dispatch] = useReducer(reducer, {
    phase: 'catalog',
    provider: initial.provider ?? getStrliProviderPreset('nvidia'),
    models: [],
    excludedCount: 0,
    loading: true,
    revision: 0,
    error: initial.error,
    warning: null,
    confirmEmptyKey: false,
    contextReturnPhase: 'model',
    keyReturnPhase: 'catalog',
  });
  const source = strliProviderSource(draft.provider.baseUrl);
  const sourceLabel =
    source === 'local'
      ? '本地模型'
      : source === 'nvidia'
        ? 'NVIDIA Build'
        : '自定义服务';
  const fallbackProvider = useMemo(() => {
    try {
      return loadStrliFallbackProviderConfig(draft.provider);
    } catch {
      return undefined;
    }
  }, [draft.provider]);
  const sourcePresets =
    draft.phase === 'sources'
      ? (() => {
          const safePreset = (target: 'nvidia' | 'local') => {
            try {
              return getStrliProviderPreset(target);
            } catch {
              return undefined;
            }
          };
          return {
            nvidia: safePreset('nvidia'),
            local: safePreset('local'),
          };
        })()
      : undefined;
  const modelItems = useMemo(() => {
    const models = [...draft.models].sort(
      (a, b) =>
        Number(b.id === draft.provider.model) -
        Number(a.id === draft.provider.model),
    );
    const items: GenericListItem[] = models.map((model) => ({
      key: model.id,
      label: `${model.id}${model.id === initial.provider?.model && draft.provider.baseUrl === initial.provider.baseUrl ? ' · 当前' : ''}`,
      model,
    }));
    return [
      ...items,
      {
        key: ':source',
        label: '切换模型服务 · NVIDIA Build / 本地备用 / 自定义',
        action: 'sources',
      },
      { key: ':refresh', label: '刷新模型列表', action: 'refresh' },
      { key: ':manual', label: '手动输入模型 ID', action: 'model' },
      {
        key: ':context',
        label: `修改上下文窗口（当前 ${draft.provider.contextWindow} tokens）`,
        action: 'context',
      },
      {
        key: ':timeout',
        label: `修改请求超时（当前 ${draft.provider.timeoutSeconds} 秒）`,
        action: 'timeout',
      },
      {
        key: ':key',
        label: draft.provider.apiKey
          ? '更换 / 清除此服务的 API Key'
          : '设置此服务的 API Key',
        action: 'catalogKey',
      },
      { key: ':settings', label: '修改服务地址', action: 'url' },
    ];
  }, [
    draft.models,
    draft.provider.model,
    draft.provider.baseUrl,
    draft.provider.contextWindow,
    draft.provider.timeoutSeconds,
    draft.provider.apiKey,
    initial.provider,
  ]);

  useEffect(() => {
    if (draft.phase !== 'catalog') return;
    const controller = new AbortController();
    dispatch({ type: 'loading' });
    void fetchStrliModels(draft.provider, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          dispatch({
            type: 'loaded',
            models: result.models,
            excludedCount: result.excludedCount,
          });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          dispatch({
            type: 'error',
            value:
              error instanceof Error ? error.message : '无法加载模型列表。',
          });
      });
    return () => controller.abort();
  }, [draft.phase, draft.provider, draft.revision]);

  const cancel = () => {
    if (initial.provider) {
      onAuthError(null);
      setAuthState(AuthState.Authenticated);
    } else dispatch({ type: 'phase', phase: 'catalog' });
  };
  useKeypress(
    (key) => {
      if (draft.phase === 'sources' && keyMatchers[Command.ESCAPE](key)) {
        cancel();
        return true;
      }
      return false;
    },
    { isActive: draft.phase === 'sources', priority: true },
  );

  const persistProvider = (nextProvider: StrliProviderConfig) => {
    const provider = saveStrliProviderConfig(nextProvider);
    settings.setValue(
      SettingScope.User,
      'security.auth.selectedType',
      AuthType.STRLI_API,
    );
    settings.setValue(SettingScope.User, 'model.name', provider.model);
    config.setModel(provider.model);
    onAuthError(null);
    setAuthState(AuthState.Unauthenticated);
  };

  const selectSource = (value: string) => {
    try {
      if (value === 'local' || value === 'nvidia')
        dispatch({ type: 'provider', provider: getStrliProviderPreset(value) });
      else if (value === 'custom') dispatch({ type: 'phase', phase: 'url' });
      else cancel();
    } catch (error) {
      dispatch({
        type: 'error',
        value: error instanceof Error ? error.message : '无法读取服务配置。',
      });
    }
  };
  const selectItem = (item: GenericListItem) => {
    try {
      if (item['action'] === 'refresh') dispatch({ type: 'refresh' });
      else if (item['action'] === 'sources')
        dispatch({ type: 'phase', phase: 'sources' });
      else if (item['action'] === 'model')
        dispatch({ type: 'phase', phase: 'model' });
      else if (item['action'] === 'context')
        dispatch({ type: 'enterContext', returnPhase: 'catalog' });
      else if (item['action'] === 'timeout')
        dispatch({ type: 'phase', phase: 'timeout' });
      else if (item['action'] === 'url')
        dispatch({ type: 'phase', phase: 'url' });
      else if (item['action'] === 'catalogKey')
        dispatch({ type: 'phase', phase: 'catalogKey' });
      else {
        const model = draft.models.find((entry) => entry.id === item.key);
        if (!model) return;
        const nextProvider: StrliProviderConfig = {
          ...draft.provider,
          model: model.id,
          contextWindow: model.contextWindow ?? draft.provider.contextWindow,
        };
        if (source === 'local' || Boolean(nextProvider.apiKey)) {
          persistProvider(nextProvider);
        } else {
          dispatch({
            type: 'needKey',
            provider: nextProvider,
            returnPhase: 'catalog',
          });
        }
      }
    } catch (error) {
      dispatch({
        type: 'error',
        value: error instanceof Error ? error.message : '保存模型配置失败。',
      });
    }
  };
  const submit = (raw: string) => {
    const value = raw.trim();
    try {
      if (draft.phase === 'catalogKey') {
        if (value.length > 16384 || /[^\x21-\x7e]/.test(value))
          throw new Error('API Key 必须是可打印的非空白 ASCII 字符。');
        if (!value && source !== 'local' && !draft.provider.apiKey) {
          throw new Error(
            '云端服务尚未配置 API Key，请输入有效密钥（按 Esc 返回列表）。',
          );
        }
        dispatch({ type: 'credentials', value });
      } else if (draft.phase === 'url') {
        const baseUrl = normalizeStrliBaseUrl(value);
        const saved = loadStrliProviderConfigForEndpoint(baseUrl);
        dispatch({
          type: 'provider',
          provider: saved ?? {
            ...draft.provider,
            baseUrl,
            model: '',
            apiKey: '',
            embeddingModel: undefined,
          },
        });
      } else if (draft.phase === 'model') {
        if (!value || value.length > 256 || /\p{Cc}/u.test(value))
          throw new Error('请填写有效的模型名称。');
        dispatch({ type: 'manualModel', modelId: value });
      } else if (draft.phase === 'context') {
        if (
          !/^\d+$/.test(value) ||
          Number(value) < 1024 ||
          Number(value) > 4000000
        )
          throw new Error('上下文窗口必须是 1024 到 4000000 之间的整数。');
        const contextWindow = Number(value);
        if (draft.contextReturnPhase === 'catalog') {
          dispatch({ type: 'contextOnly', value: contextWindow });
          return;
        }
        const nextProvider: StrliProviderConfig = {
          ...draft.provider,
          contextWindow,
        };
        if (source === 'local' || Boolean(nextProvider.apiKey)) {
          persistProvider(nextProvider);
        } else {
          dispatch({
            type: 'needKey',
            provider: nextProvider,
            returnPhase: 'context',
          });
        }
      } else if (draft.phase === 'timeout') {
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 3600)
          throw new Error('请求超时必须是 1 到 3600 秒之间的整数。');
        const timeoutSeconds = Number(value);
        const nextProvider: StrliProviderConfig = {
          ...draft.provider,
          timeoutSeconds,
        };
        if (
          initial.provider &&
          draft.provider.baseUrl === initial.provider.baseUrl &&
          Boolean(draft.provider.model) &&
          (source === 'local' || Boolean(draft.provider.apiKey))
        ) {
          persistProvider(nextProvider);
          return;
        }
        dispatch({ type: 'timeoutOnly', value: timeoutSeconds });
      } else if (draft.phase === 'key') {
        if (value.length > 16384 || /[^\x21-\x7e]/.test(value))
          throw new Error('API Key 必须是可打印的非空白 ASCII 字符。');
        const effectiveKey = value || draft.provider.apiKey;
        if (!effectiveKey) {
          if (source === 'nvidia') {
            dispatch({
              type: 'error',
              value:
                '云端模型（NVIDIA Build）必须填写 API Key，请输入有效密钥（如 nvapi-...）后再按 Enter 保存。',
            });
            return;
          }
          if (source === 'custom' && !draft.confirmEmptyKey) {
            dispatch({
              type: 'warning',
              value:
                '远程服务未填写 API Key，大多数云端接口会鉴权失败；请输入密钥，或再次按 Enter 确认无密钥保存。',
            });
            return;
          }
        }
        persistProvider({
          ...draft.provider,
          apiKey: effectiveKey,
        });
      }
    } catch (error) {
      dispatch({
        type: 'error',
        value: error instanceof Error ? error.message : '保存模型配置失败。',
      });
    }
  };
  const back = () =>
    dispatch({
      type: 'phase',
      phase:
        draft.phase === 'url'
          ? 'sources'
          : draft.phase === 'key'
            ? draft.keyReturnPhase
            : draft.phase === 'context'
              ? draft.contextReturnPhase
              : 'catalog',
    });
  const fields = {
    catalogKey: {
      label: draft.provider.apiKey
        ? '此服务的 API Key（已配置 · 留空回车清除）'
        : source === 'local'
          ? '此服务的 API Key（本地服务免密钥，可选）'
          : '此服务的 API Key（云端服务必填）',
      value: '',
      placeholder:
        source === 'nvidia'
          ? '输入 nvapi-... 密钥，用于读取模型列表'
          : '输入该服务的密钥，用于读取模型列表',
    },
    url: {
      label: 'Base URL · 本地或自定义服务地址',
      value: draft.provider.baseUrl,
      placeholder: STRLI_LOCAL_BASE_URL,
    },
    model: {
      label: '手动输入模型 ID',
      value: draft.provider.model,
      placeholder: '输入服务实际提供的模型 ID',
    },
    context: {
      label:
        draft.contextReturnPhase === 'model'
          ? '步骤 1/2 · 上下文窗口（tokens）'
          : '上下文窗口 · tokens',
      value: String(draft.provider.contextWindow),
      placeholder: '输入服务实际支持的上下文窗口',
    },
    timeout: {
      label: '请求超时 · 秒（1 - 3600）',
      value: String(draft.provider.timeoutSeconds),
      placeholder: '输入单次请求超时秒数，例如 600',
    },
    key: {
      label: draft.provider.apiKey
        ? 'API Key（已配置 · 直接回车保留，输入新值替换）'
        : source === 'local'
          ? 'API Key（可选 · 本地服务可直接回车跳过）'
          : source === 'nvidia'
            ? 'API Key（必填 · NVIDIA Build）'
            : 'API Key（云端服务通常必填）',
      value: '',
      placeholder:
        source === 'local'
          ? '本地无鉴权服务可直接回车'
          : source === 'nvidia'
            ? '输入 NVIDIA API Key（nvapi-...）'
            : '输入该服务的 API Key',
    },
  };
  const field =
    draft.phase !== 'catalog' && draft.phase !== 'sources'
      ? fields[draft.phase]
      : undefined;
  const keyStatusText =
    source === 'local'
      ? '密钥：免密钥（本地）'
      : draft.provider.apiKey
        ? '密钥：已配置'
        : source === 'nvidia'
          ? '密钥：未配置（云端必填）'
          : '密钥：未配置（建议填写）';
  return (
    <Box
      borderStyle="round"
      borderColor={theme.ui.focus}
      flexDirection="column"
      padding={1}
      width="100%"
    >
      <Text bold color={theme.text.primary}>
        模型配置 · {draft.phase === 'sources' ? '选择模型服务' : sourceLabel}
      </Text>
      <Text color={theme.text.secondary}>
        {draft.provider.baseUrl} · {keyStatusText} · 超时：
        {draft.provider.timeoutSeconds}s
        {source !== 'local' && fallbackProvider?.model
          ? ` · 本地备用：${fallbackProvider.model}`
          : ''}
      </Text>
      {draft.phase === 'catalog' && (
        <>
          <Text color={theme.text.secondary}>
            {draft.loading
              ? '正在读取服务的模型列表…'
              : `对话模型 ${draft.models.length} 个${draft.excludedCount ? `，已过滤 ${draft.excludedCount} 个非对话模型` : ''}`}
          </Text>
          {!draft.loading && !draft.models.length && !draft.error && (
            <Text color={theme.text.secondary}>
              服务尚未提供对话模型。可安装模型、刷新或切换服务。
            </Text>
          )}
          <Box height={Math.max(12, Math.min(22, terminalHeight - 15))}>
            <SearchableList
              key={`${draft.provider.baseUrl}:${draft.revision}:${draft.loading ? 'loading' : 'ready'}`}
              items={modelItems}
              onSelect={selectItem}
              onClose={() => dispatch({ type: 'phase', phase: 'sources' })}
              useSearch={useModelSearch}
              searchPlaceholder="输入模型名称搜索；Esc 切换服务"
              maxItemsToShow={Math.max(3, Math.min(8, terminalHeight - 24))}
              resetSelectionOnItemsChange
              renderItem={(item, active) => (
                <Text
                  color={active ? theme.status.success : theme.text.primary}
                  wrap="truncate-end"
                >
                  {active ? '● ' : '  '}
                  {item.label}
                </Text>
              )}
            />
          </Box>
          <Text color={theme.text.secondary}>
            ↑↓ 选择 · Enter 确认 · Esc 切换服务
          </Text>
        </>
      )}
      {draft.phase === 'sources' && (
        <Box marginTop={1}>
          <RadioButtonSelect
            items={[
              {
                key: 'nvidia',
                value: 'nvidia',
                label: `NVIDIA Build（默认）· 云端模型（${sourcePresets?.nvidia?.apiKey ? '已配置密钥' : '需 API Key'}）`,
              },
              {
                key: 'local',
                value: 'local',
                label: `本地模型（备用）· Ollama / vLLM（${sourcePresets?.local?.model ? `已配置：${sourcePresets.local.model} · 免密钥` : '免密钥'}）`,
              },
              {
                key: 'custom',
                value: 'custom',
                label: '输入本地或自定义服务地址',
              },
              {
                key: 'cancel',
                value: 'cancel',
                label: initial.provider ? '取消并返回对话' : '返回模型列表',
              },
            ]}
            onSelect={selectSource}
            priority
          />
        </Box>
      )}
      {field && (
        <>
          {(draft.phase === 'context' ||
            draft.phase === 'timeout' ||
            draft.phase === 'key') &&
            Boolean(draft.provider.model) && (
              <Box marginTop={1}>
                <Text color={theme.text.secondary}>
                  目标模型：{draft.provider.model} · 上下文：
                  {draft.provider.contextWindow} tokens · 超时：
                  {draft.provider.timeoutSeconds}s
                </Text>
              </Box>
            )}
          <Box marginTop={1}>
            <Text>{field.label}</Text>
          </Box>
          <Box
            marginTop={1}
            borderStyle="round"
            borderColor={theme.border.default}
            paddingX={1}
          >
            <ModelField
              key={draft.phase}
              value={field.value}
              secret={draft.phase === 'key' || draft.phase === 'catalogKey'}
              placeholder={field.placeholder}
              onSubmit={submit}
              onCancel={back}
            />
          </Box>
          {draft.phase === 'key' && (
            <Box marginTop={1} flexDirection="column">
              <Text color={theme.text.secondary}>
                {draft.provider.apiKey
                  ? '目标服务已有密钥：直接回车保留，输入新值替换。'
                  : source === 'local'
                    ? '本地服务通常无需密钥，直接回车即可完成保存。'
                    : '云端服务需要有效的 API Key；密钥输入隐藏，仅保存到当前用户可读的配置文件。'}
              </Text>
              {initial.provider?.baseUrl !== draft.provider.baseUrl && (
                <Text color={theme.text.secondary}>
                  服务地址已改变，仅使用目标服务自己的密钥，不会复用其他服务的密钥。
                </Text>
              )}
            </Box>
          )}
          <Text color={theme.text.secondary}>
            Enter{' '}
            {draft.phase === 'key' || draft.phase === 'timeout'
              ? '保存'
              : '下一步或保存'}{' '}
            · Esc 返回
          </Text>
        </>
      )}
      {draft.warning && (
        <Text color={theme.status.warning}>! {draft.warning}</Text>
      )}
      {draft.error && <Text color={theme.status.error}>✖ {draft.error}</Text>}
    </Box>
  );
}
