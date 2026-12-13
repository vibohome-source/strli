/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text } from 'ink';
import { getConfigDirName } from '@google/gemini-cli-core';
import { theme } from '../semantic-colors.js';
import { useUIState } from '../contexts/UIStateContext.js';
import {
  useKeyBindingConfig,
  useReloadKeybindings,
} from '../hooks/useKeyMatchers.js';
import { useKeypress, type Key } from '../hooks/useKeypress.js';
import { useSearchBuffer } from '../hooks/useSearchBuffer.js';
import {
  Command,
  KeyBinding,
  commandDescriptions,
  formatKeyBindingPattern,
  getCustomizedCommands,
  getEffectiveDefaultKeyBindingConfig,
  keyToBindingPattern,
  parseKeybindingList,
  resetAllUserKeybindings,
  saveUserKeybindingOverride,
  type KeyBindingConfig,
} from '../key/keyBindings.js';
import { formatKeyBinding } from '../key/keybindingUtils.js';
import {
  SearchableList,
  type GenericListItem,
} from './shared/SearchableList.js';
import { TextInput } from './shared/TextInput.js';
import { useTextBuffer } from './shared/text-buffer.js';

interface Props {
  onClose: () => void;
}

type Phase = 'list' | 'edit' | 'manual';

const FEATURED_COMMANDS: readonly Command[] = [
  Command.CYCLE_APPROVAL_MODE,
  Command.TOGGLE_YOLO,
  Command.TOGGLE_YOLO_PRO,
  Command.SUBMIT,
  Command.NEWLINE,
  Command.CLEAR_SCREEN,
  Command.PAGE_UP,
  Command.PAGE_DOWN,
  Command.SCROLL_OUTPUT_UP,
  Command.SCROLL_OUTPUT_DOWN,
  Command.SHOW_MORE_LINES,
  Command.REVERSE_SEARCH,
  Command.OPEN_EXTERNAL_EDITOR,
  Command.TOGGLE_MARKDOWN,
  Command.TOGGLE_BACKGROUND_SHELL,
  Command.FOCUS_SHELL_INPUT,
];

const ZH_LABELS: Partial<Record<Command, string>> = {
  [Command.CYCLE_APPROVAL_MODE]: '切换审批 / Plan 模式',
  [Command.TOGGLE_YOLO]: '切换 YOLO 自动批准模式',
  [Command.TOGGLE_YOLO_PRO]: '切换 YOLO Pro 模式',
  [Command.SUBMIT]: '发送消息',
  [Command.NEWLINE]: '输入框换行',
  [Command.CLEAR_SCREEN]: '清屏并重绘界面',
  [Command.PAGE_UP]: '向上翻页',
  [Command.PAGE_DOWN]: '向下翻页',
  [Command.SCROLL_OUTPUT_UP]: '向上滚动命令回显框',
  [Command.SCROLL_OUTPUT_DOWN]: '向下滚动命令回显框',
  [Command.SHOW_MORE_LINES]: '展开 / 折叠命令回显详情',
  [Command.REVERSE_SEARCH]: '历史命令搜索',
  [Command.OPEN_EXTERNAL_EDITOR]: '在外部编辑器中编辑',
  [Command.TOGGLE_MARKDOWN]: '切换 Markdown 渲染',
  [Command.TOGGLE_BACKGROUND_SHELL]: '切换后台终端显示',
  [Command.FOCUS_SHELL_INPUT]: '聚焦终端 / 后台面板',
  [Command.UNFOCUS_SHELL_INPUT]: '切出终端 / 后台面板',
  [Command.ESCAPE]: '取消 / 退出面板',
  [Command.QUIT]: '中断或退出程序',
};

function commandTitle(cmd: Command): string {
  return ZH_LABELS[cmd] ?? cmd;
}

function formatBindingsDisplay(
  bindings: readonly KeyBinding[] | undefined,
): string {
  if (!bindings || bindings.length === 0) {
    return '(未绑定)';
  }
  return bindings.map((binding) => formatKeyBinding(binding)).join(' / ');
}

function formatPatternDisplay(pattern: string): string {
  try {
    return formatKeyBinding(new KeyBinding(pattern));
  } catch {
    return pattern;
  }
}

function buildOrderedCommands(): Command[] {
  const all = Object.values(Command);
  const featuredSet = new Set<Command>(FEATURED_COMMANDS);
  return [...FEATURED_COMMANDS, ...all.filter((cmd) => !featuredSet.has(cmd))];
}

const ORDERED_COMMANDS: readonly Command[] = buildOrderedCommands();

function ManualPatternInput({
  initialValue,
  onSubmit,
  onCancel,
}: {
  initialValue: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const { terminalWidth } = useUIState();
  const buffer = useTextBuffer({
    initialText: initialValue,
    initialCursorOffset: initialValue.length,
    viewport: { width: Math.max(10, terminalWidth - 14), height: 3 },
    singleLine: true,
    inputFilter: (text) => text.replace(/[\r\n]/g, ''),
  });
  return (
    <TextInput
      buffer={buffer}
      placeholder="输入快捷键（如 f2 或 tab, shift+tab），留空回车恢复默认"
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function useKeybindingSearch({ items }: { items: GenericListItem[] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchBuffer = useSearchBuffer({ onChange: setSearchQuery });
  const query = searchQuery.trim().toLocaleLowerCase();
  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (item['action']) return true;
        const searchable = String(item['searchText'] ?? item.label);
        return searchable.toLocaleLowerCase().includes(query);
      }),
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

export function KeybindingsDialog({ onClose }: Props) {
  const { terminalHeight } = useUIState();
  const keyBindingConfig: KeyBindingConfig = useKeyBindingConfig();
  const reloadKeybindings = useReloadKeybindings();
  const defaultConfig = useMemo(
    () => getEffectiveDefaultKeyBindingConfig(),
    [],
  );

  const [phase, setPhase] = useState<Phase>('list');
  const [selectedCommand, setSelectedCommand] = useState<Command>(
    Command.CYCLE_APPROVAL_MODE,
  );
  const [pendingPattern, setPendingPattern] = useState<string | null>(null);
  const [conflictWith, setConflictWith] = useState<string | null>(null);
  const [customized, setCustomized] = useState<Set<Command>>(() => new Set());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const busyRef = useRef(false);

  const refreshCustomized = useCallback(async () => {
    const next = await getCustomizedCommands();
    setCustomized(next);
  }, []);

  useEffect(() => {
    void refreshCustomized();
  }, [refreshCustomized]);

  const listItems = useMemo<GenericListItem[]>(() => {
    const cmdItems: GenericListItem[] = ORDERED_COMMANDS.map((cmd) => {
      const title = commandTitle(cmd);
      const keysText = formatBindingsDisplay(keyBindingConfig.get(cmd));
      const customBadge = customized.has(cmd) ? ' · 已自定义' : '';
      const rawPatterns = (keyBindingConfig.get(cmd) ?? [])
        .map(formatKeyBindingPattern)
        .join(' ');
      return {
        key: cmd,
        label: `${title} [${keysText}]${customBadge}`,
        searchText: `${title} ${cmd} ${commandDescriptions[cmd]} ${keysText} ${rawPatterns}`,
        commandId: cmd,
      };
    });
    return [
      ...cmdItems,
      {
        key: ':resetAll',
        label: '恢复全部默认快捷键',
        action: 'resetAll',
      },
    ];
  }, [keyBindingConfig, customized]);

  const findConflict = useCallback(
    (target: Command, pattern: string): Command | undefined => {
      let parsed: KeyBinding;
      try {
        parsed = new KeyBinding(pattern);
      } catch {
        return undefined;
      }
      for (const [cmd, bindings] of keyBindingConfig.entries()) {
        if (cmd === target) continue;
        if (bindings.some((binding) => binding.equals(parsed))) {
          return cmd;
        }
      }
      return undefined;
    },
    [keyBindingConfig],
  );

  const applyOverride = useCallback(
    async (
      cmd: Command,
      patterns: string[] | null,
      feedback: string,
    ): Promise<void> => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        const result = await saveUserKeybindingOverride(cmd, patterns);
        if (result.errors.length > 0) {
          setErrorMessage(result.errors.join('；'));
          return;
        }
        await reloadKeybindings();
        await refreshCustomized();
        setPendingPattern(null);
        setConflictWith(null);
        setErrorMessage(null);
        setStatusMessage(feedback);
        setPhase('list');
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : '保存快捷键失败。',
        );
      } finally {
        busyRef.current = false;
      }
    },
    [reloadKeybindings, refreshCustomized],
  );

  const applyResetAll = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await resetAllUserKeybindings();
      await reloadKeybindings();
      await refreshCustomized();
      setPendingPattern(null);
      setConflictWith(null);
      setErrorMessage(null);
      setStatusMessage('已恢复全部默认快捷键（立即生效）。');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : '重置快捷键失败。',
      );
    } finally {
      busyRef.current = false;
    }
  }, [reloadKeybindings, refreshCustomized]);

  const handleSelectItem = useCallback(
    (item: GenericListItem) => {
      if (item['action'] === 'resetAll') {
        void applyResetAll();
        return;
      }
      const cmd = ORDERED_COMMANDS.find((entry) => entry === item.key);
      if (!cmd) return;
      setSelectedCommand(cmd);
      setPendingPattern(null);
      setConflictWith(null);
      setErrorMessage(null);
      setStatusMessage(null);
      setPhase('edit');
    },
    [applyResetAll],
  );

  const handleEditKeypress = useCallback(
    (key: Key): boolean | void => {
      if (key.name === 'escape') {
        setPendingPattern(null);
        setConflictWith(null);
        setErrorMessage(null);
        setPhase('list');
        return true;
      }
      if (key.ctrl && !key.alt && !key.shift && !key.cmd && key.name === 't') {
        setPendingPattern(null);
        setConflictWith(null);
        setErrorMessage(null);
        setPhase('manual');
        return true;
      }
      if (key.ctrl && !key.alt && !key.shift && !key.cmd && key.name === 'r') {
        void applyOverride(
          selectedCommand,
          null,
          `已恢复「${commandTitle(selectedCommand)}」默认快捷键。`,
        );
        return true;
      }
      if (
        pendingPattern !== null &&
        (key.name === 'return' || key.name === 'enter') &&
        !key.ctrl &&
        !key.alt &&
        !key.shift &&
        !key.cmd
      ) {
        void applyOverride(
          selectedCommand,
          [pendingPattern],
          `已将「${commandTitle(selectedCommand)}」快捷键设为 ${formatPatternDisplay(pendingPattern)}（立即生效）。`,
        );
        return true;
      }

      const pattern = keyToBindingPattern(key);
      if (!pattern) {
        setErrorMessage('无法识别该按键组合，请重试或按 Ctrl+T 手动输入。');
        return true;
      }
      setErrorMessage(null);

      const conflict = findConflict(selectedCommand, pattern);
      if (conflict) {
        setPendingPattern(pattern);
        setConflictWith(commandTitle(conflict));
        return true;
      }

      void applyOverride(
        selectedCommand,
        [pattern],
        `已将「${commandTitle(selectedCommand)}」快捷键设为 ${formatPatternDisplay(pattern)}（立即生效）。`,
      );
      return true;
    },
    [applyOverride, findConflict, pendingPattern, selectedCommand],
  );

  useKeypress(handleEditKeypress, {
    isActive: phase === 'edit',
    priority: true,
  });

  const handleManualSubmit = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        void applyOverride(
          selectedCommand,
          null,
          `已恢复「${commandTitle(selectedCommand)}」默认快捷键。`,
        );
        return;
      }
      try {
        const patterns = parseKeybindingList(trimmed);
        void applyOverride(
          selectedCommand,
          patterns,
          `已将「${commandTitle(selectedCommand)}」快捷键设为 ${patterns.map(formatPatternDisplay).join(' / ')}（立即生效）。`,
        );
      } catch (error) {
        setErrorMessage(
          error instanceof Error ? error.message : '快捷键格式无效。',
        );
      }
    },
    [applyOverride, selectedCommand],
  );

  const currentPatternsValue = useMemo(
    () =>
      (keyBindingConfig.get(selectedCommand) ?? [])
        .map(formatKeyBindingPattern)
        .join(', '),
    [keyBindingConfig, selectedCommand],
  );

  return (
    <Box
      borderStyle="round"
      borderColor={theme.ui.focus}
      flexDirection="column"
      padding={1}
      width="100%"
    >
      <Text bold color={theme.text.primary}>
        快捷键设置 · Keyboard Shortcuts
      </Text>
      <Text color={theme.text.secondary}>
        修改后立即生效并保存到 ~/{getConfigDirName()}/keybindings.json（Plan
        切换默认绑定 Tab）
      </Text>

      {phase === 'list' && (
        <>
          <Box
            marginTop={1}
            height={Math.max(12, Math.min(20, terminalHeight - 15))}
          >
            <SearchableList
              items={listItems}
              onSelect={handleSelectItem}
              onClose={onClose}
              useSearch={useKeybindingSearch}
              searchPlaceholder="搜索命令或按键（如 plan、tab、f2）"
              maxItemsToShow={Math.max(4, Math.min(10, terminalHeight - 22))}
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
            ↑↓ 选择 · Enter 录制 / 修改快捷键 · Esc 关闭
          </Text>
        </>
      )}

      {phase === 'edit' && (
        <Box marginTop={1} flexDirection="column">
          <Text bold color={theme.text.accent}>
            {commandTitle(selectedCommand)} ({selectedCommand})
          </Text>
          <Text color={theme.text.secondary}>
            {commandDescriptions[selectedCommand]}
          </Text>
          <Text color={theme.text.secondary}>
            当前绑定：
            {formatBindingsDisplay(keyBindingConfig.get(selectedCommand))}
            {' · '}默认：
            {formatBindingsDisplay(defaultConfig.get(selectedCommand))}
          </Text>
          <Box
            marginTop={1}
            borderStyle="round"
            borderColor={theme.border.default}
            paddingX={1}
          >
            <Text color={theme.text.primary}>
              {pendingPattern
                ? `待确认按键：${formatPatternDisplay(pendingPattern)}`
                : '请直接按下新的快捷键（如 F2、Tab、Ctrl+P、Alt+M）…'}
            </Text>
          </Box>
          {pendingPattern && conflictWith && (
            <Box marginTop={1}>
              <Text color={theme.status.warning}>
                ! 快捷键 {formatPatternDisplay(pendingPattern)} 已被「
                {conflictWith}」使用；按 Enter
                确认覆盖保存，按其他键重新录制，或按 Esc 取消。
              </Text>
            </Box>
          )}
          <Box marginTop={1}>
            <Text color={theme.text.secondary}>
              Ctrl+T 切换手动文本输入（SSH 备用） · Ctrl+R 恢复此项默认 · Esc
              返回列表
            </Text>
          </Box>
        </Box>
      )}

      {phase === 'manual' && (
        <Box marginTop={1} flexDirection="column">
          <Text bold color={theme.text.accent}>
            手动输入快捷键 · {commandTitle(selectedCommand)} ({selectedCommand})
          </Text>
          <Text color={theme.text.secondary}>
            多个快捷键用逗号分隔（例如 f2 或 tab,
            shift+tab），留空并回车恢复默认
          </Text>
          <Box
            marginTop={1}
            borderStyle="round"
            borderColor={theme.border.default}
            paddingX={1}
          >
            <ManualPatternInput
              key={selectedCommand}
              initialValue={currentPatternsValue}
              onSubmit={handleManualSubmit}
              onCancel={() => {
                setErrorMessage(null);
                setPhase('edit');
              }}
            />
          </Box>
          <Text color={theme.text.secondary}>Enter 保存 · Esc 返回录制</Text>
        </Box>
      )}

      {statusMessage && (
        <Box marginTop={1}>
          <Text color={theme.status.success}>✓ {statusMessage}</Text>
        </Box>
      )}
      {errorMessage && (
        <Box marginTop={1}>
          <Text color={theme.status.error}>✖ {errorMessage}</Text>
        </Box>
      )}
    </Box>
  );
}
