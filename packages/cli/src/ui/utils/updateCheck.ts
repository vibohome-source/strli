/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type semver from 'semver';
import type { LoadedSettings } from '../../config/settings.js';
import { checkStrliUpdate } from '../../services/strliUpdater.js';

export const FETCH_TIMEOUT_MS = 3000;

export interface UpdateInfo {
  latest: string;
  current: string;
  name: string;
  type?: semver.ReleaseType;
}

export interface UpdateObject {
  message: string;
  update: UpdateInfo;
  isUpdating?: boolean;
}

export async function checkForUpdates(
  settings: LoadedSettings,
): Promise<UpdateObject | null> {
  const env = process.env;
  if (
    settings.merged.general?.enableAutoUpdateNotification === false ||
    env['STRLI_DISABLE_UPDATE_CHECK'] === '1' ||
    env['DEV'] === 'true'
  ) {
    return null;
  }

  try {
    const result = await checkStrliUpdate({ timeoutMs: FETCH_TIMEOUT_MS });
    if (!result.hasUpdate) {
      return null;
    }

    const actionHint =
      result.installContext.mode === 'tarball-writable' || !result.manualCommand
        ? '输入 /update 立即在线更新'
        : `输入 /update 查看详情，或运行: ${result.manualCommand}`;

    return {
      message: `发现 Strli Agent 新版本: ${result.currentVersion} → ${result.latestDisplayVersion}\n${actionHint}`,
      update: {
        current: result.currentVersion,
        latest: result.latestVersion,
        name: 'strli-agent',
      },
      isUpdating: false,
    };
  } catch {
    return null;
  }
}
