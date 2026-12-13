/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { isYoloProRequested } from './approvalModeArgs.js';

describe('isYoloProRequested', () => {
  it('detects --approval-mode yolo_pro', () => {
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode', 'yolo_pro']),
    ).toBe(true);
  });

  it('detects --approval-mode=yolo_pro', () => {
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode=yolo_pro']),
    ).toBe(true);
  });

  it('ignores values after --', () => {
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '--',
        '--approval-mode',
        'yolo_pro',
      ]),
    ).toBe(false);
  });

  it('ignores yolo_pro inside prompt values', () => {
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '-p',
        '--approval-mode',
        'yolo_pro',
      ]),
    ).toBe(false);
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '--prompt',
        '--approval-mode=yolo_pro',
      ]),
    ).toBe(false);
  });

  it('uses the last --approval-mode value', () => {
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '--approval-mode',
        'yolo_pro',
        '--approval-mode',
        'default',
      ]),
    ).toBe(false);
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '--approval-mode=default',
        '--approval-mode=yolo_pro',
      ]),
    ).toBe(true);
  });

  it('keeps an earlier YOLO Pro request when -- ends option parsing', () => {
    expect(
      isYoloProRequested([
        'node',
        'gemini',
        '--approval-mode',
        'yolo_pro',
        '--',
        '--approval-mode',
        'default',
      ]),
    ).toBe(true);
  });

  it('ignores other approval modes', () => {
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode', 'yolo']),
    ).toBe(false);
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode=default']),
    ).toBe(false);
  });

  it('detects --approval-mode yolopro alias', () => {
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode', 'yolopro']),
    ).toBe(true);
    expect(
      isYoloProRequested(['node', 'gemini', '--approval-mode=yolopro']),
    ).toBe(true);
  });

  it.each([
    ['--yolopro=false'],
    ['--yolopro', '--no-yolopro'],
    ['--yolo', '--yolopro'],
    ['--yolopro', '--approval-mode', 'default'],
  ])('requires an unambiguous Pro request (%s)', (...args) => {
    expect(isYoloProRequested(['node', 'strli', ...args])).toBe(false);
  });

  it('detects the --yolopro shortcut flag', () => {
    expect(isYoloProRequested(['node', 'gemini', '--yolopro'])).toBe(true);
  });

  it('ignores --yolopro inside prompt values', () => {
    expect(isYoloProRequested(['node', 'gemini', '-p', '--yolopro'])).toBe(
      false,
    );
    expect(
      isYoloProRequested(['node', 'gemini', '--prompt', '--yolopro']),
    ).toBe(false);
  });
});
