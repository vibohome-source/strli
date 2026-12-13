/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderWithProviders } from '../../test-utils/render.js';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrivacyNotice } from './PrivacyNotice.js';
import type { Config } from '@google/gemini-cli-core';

// Mock child components
vi.mock('./GeminiPrivacyNotice.js', async () => {
  const { Text } = await import('ink');
  return {
    GeminiPrivacyNotice: () => <Text>GeminiPrivacyNotice</Text>,
  };
});

vi.mock('./CloudPaidPrivacyNotice.js', async () => {
  const { Text } = await import('ink');
  return {
    CloudPaidPrivacyNotice: () => <Text>CloudPaidPrivacyNotice</Text>,
  };
});

vi.mock('./CloudFreePrivacyNotice.js', async () => {
  const { Text } = await import('ink');
  return {
    CloudFreePrivacyNotice: () => <Text>CloudFreePrivacyNotice</Text>,
  };
});

describe('PrivacyNotice', () => {
  const onExit = vi.fn();
  const mockConfig = {
    getContentGeneratorConfig: vi.fn(),
  } as unknown as Config;

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('renders Strli Agent privacy and data notice', async () => {
    const { lastFrame, unmount } = await renderWithProviders(
      <PrivacyNotice config={mockConfig} onExit={onExit} />,
    );

    const frame = lastFrame();
    expect(frame).toContain('Strli Agent Privacy & Data Notice');
    expect(frame).toContain('~/.config/strli/model.json');
    expect(frame).toContain('Press Esc to exit.');
    unmount();
  });
});
