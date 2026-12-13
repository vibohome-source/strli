/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { AuthType, loadStrliProviderConfig } from '@google/gemini-cli-core';
import { loadEnvironment, loadSettings } from './settings.js';

export async function validateAuthMethod(
  authMethod: string,
): Promise<string | null> {
  loadEnvironment(loadSettings().merged, process.cwd());
  if (authMethod !== AuthType.STRLI_API) {
    return 'Google 登录已移除，请配置模型服务。';
  }
  try {
    loadStrliProviderConfig();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : '无法读取模型配置。';
  }
}
