/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  type AuthType,
  type Config,
  getErrorMessage,
} from '@google/gemini-cli-core';

export interface InitialAuthResult {
  authError: string | null;
}

/**
 * Handles the initial authentication flow.
 * @param config The application config.
 * @param authType The selected auth type.
 * @returns The auth result with optional error message.
 */
export async function performInitialAuth(
  config: Config,
  authType: AuthType | undefined,
): Promise<InitialAuthResult> {
  if (!authType) {
    return { authError: null };
  }

  try {
    await config.refreshAuth(authType);
  } catch (e) {
    return {
      authError: `Failed to initialize provider. Message: ${getErrorMessage(e)}`,
    };
  }

  return { authError: null };
}
