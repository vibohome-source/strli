/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';
import { createContext, useContext, useMemo } from 'react';
import { isStrliDistribution } from '@google/gemini-cli-core';
import {
  getEffectiveDefaultKeyBindingConfig,
  type KeyBindingConfig,
} from '../key/keyBindings.js';
import {
  createKeyMatchers,
  defaultKeyMatchers,
  type KeyMatchers,
} from '../key/keyMatchers.js';

interface KeyBindingsContextValue {
  matchers?: KeyMatchers;
  config?: KeyBindingConfig;
  reloadKeybindings: () => Promise<string[]>;
}

const KeyBindingsContext = createContext<KeyBindingsContextValue>({
  reloadKeybindings: async () => [],
});

export const KeyMatchersContext =
  createContext<KeyMatchers>(defaultKeyMatchers);

export const KeyMatchersProvider = ({
  children,
  value,
  config,
  reloadKeybindings,
}: {
  children: React.ReactNode;
  value: KeyMatchers;
  config?: KeyBindingConfig;
  reloadKeybindings?: () => Promise<string[]>;
}): React.JSX.Element => {
  const bindingValue = useMemo<KeyBindingsContextValue>(
    () => ({
      matchers: value,
      config,
      reloadKeybindings: reloadKeybindings ?? (async () => []),
    }),
    [value, config, reloadKeybindings],
  );
  return (
    <KeyBindingsContext.Provider value={bindingValue}>
      <KeyMatchersContext.Provider value={value}>
        {children}
      </KeyMatchersContext.Provider>
    </KeyBindingsContext.Provider>
  );
};

/**
 * Hook to retrieve the currently active key matchers.
 */
export function useKeyMatchers(): KeyMatchers {
  const { matchers } = useContext(KeyBindingsContext);
  const legacyMatchers = useContext(KeyMatchersContext);
  if (matchers) {
    return matchers;
  }
  if (legacyMatchers !== defaultKeyMatchers) {
    return legacyMatchers;
  }
  return isStrliDistribution()
    ? createKeyMatchers(getEffectiveDefaultKeyBindingConfig())
    : defaultKeyMatchers;
}

/**
 * Hook to retrieve the active KeyBindingConfig for rendering shortcut hints and dialogs.
 */
export function useKeyBindingConfig(): KeyBindingConfig {
  const { config } = useContext(KeyBindingsContext);
  return config ?? getEffectiveDefaultKeyBindingConfig();
}

/**
 * Hook to reload user keybindings immediately without restarting the CLI.
 */
export function useReloadKeybindings(): () => Promise<string[]> {
  const { reloadKeybindings } = useContext(KeyBindingsContext);
  return reloadKeybindings;
}
