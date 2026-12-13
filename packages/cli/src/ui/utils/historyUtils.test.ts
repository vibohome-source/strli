/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { CoreToolCallStatus, type HistoryItemWithoutId } from '../types.js';
import { isOnlyBackgroundPollingToolsExecuting } from './historyUtils.js';

describe('isOnlyBackgroundPollingToolsExecuting', () => {
  it('returns false when no tools are executing', () => {
    const items: HistoryItemWithoutId[] = [
      {
        type: 'tool_group',
        tools: [
          {
            callId: '1',
            name: 'Read Background Output',
            originalRequestName: 'read_background_output',
            description: 'reading',
            status: CoreToolCallStatus.Success,
            resultDisplay: 'ok',
            confirmationDetails: undefined,
          },
        ],
      },
    ];
    expect(isOnlyBackgroundPollingToolsExecuting(items)).toBe(false);
  });

  it('returns true when all executing tools are background polling tools', () => {
    const items: HistoryItemWithoutId[] = [
      {
        type: 'tool_group',
        tools: [
          {
            callId: '1',
            name: 'Read Background Output',
            originalRequestName: 'read_background_output',
            description: 'reading',
            status: CoreToolCallStatus.Executing,
            resultDisplay: undefined,
            confirmationDetails: undefined,
          },
          {
            callId: '2',
            name: 'list_background_processes',
            description: 'listing',
            status: CoreToolCallStatus.Executing,
            resultDisplay: undefined,
            confirmationDetails: undefined,
          },
        ],
      },
    ];
    expect(isOnlyBackgroundPollingToolsExecuting(items)).toBe(true);
  });

  it('returns false when a non-polling tool is also executing', () => {
    const items: HistoryItemWithoutId[] = [
      {
        type: 'tool_group',
        tools: [
          {
            callId: '1',
            name: 'Read Background Output',
            originalRequestName: 'read_background_output',
            description: 'reading',
            status: CoreToolCallStatus.Executing,
            resultDisplay: undefined,
            confirmationDetails: undefined,
          },
          {
            callId: '2',
            name: 'run_shell_command',
            description: 'running shell',
            status: CoreToolCallStatus.Executing,
            resultDisplay: undefined,
            confirmationDetails: undefined,
          },
        ],
      },
    ];
    expect(isOnlyBackgroundPollingToolsExecuting(items)).toBe(false);
  });
});
