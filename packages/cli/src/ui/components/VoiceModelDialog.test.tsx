/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders } from '../../test-utils/render.js';
import { VoiceModelDialog } from './VoiceModelDialog.js';

vi.mock('@google/gemini-cli-core', async () => {
  const actual = await vi.importActual('@google/gemini-cli-core');
  return {
    ...actual,
    isBinaryAvailable: vi.fn().mockReturnValue(true),
    WhisperModelManager: vi.fn().mockImplementation(() => ({
      isModelInstalled: vi.fn().mockReturnValue(false),
      on: vi.fn(),
      off: vi.fn(),
      downloadModel: vi.fn(),
    })),
  };
});

describe('VoiceModelDialog', () => {
  it('should display local Whisper model selection without cloud warning', async () => {
    const onClose = vi.fn();
    const { lastFrame, waitUntilReady } = await renderWithProviders(
      <VoiceModelDialog onClose={onClose} />,
    );

    await waitUntilReady();

    const frame = lastFrame();
    expect(frame).toContain('Select Whisper Model (Local)');
    expect(frame).toContain('Base (EN)');
    expect(frame).not.toContain('Gemini Live');
  });
});
