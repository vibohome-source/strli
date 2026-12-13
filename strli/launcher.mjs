#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { existsSync, readFileSync } from 'node:fs';
import console from 'node:console';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const directory = dirname(fileURLToPath(import.meta.url));
const root = dirname(directory);

if (process.argv.slice(2).includes('--source-info')) {
  const provenance = JSON.parse(
    readFileSync(join(directory, 'upstream.json'), 'utf8'),
  );
  const buildFile = join(directory, 'build-info.json');
  const build = existsSync(buildFile)
    ? JSON.parse(readFileSync(buildFile, 'utf8'))
    : { status: 'source-checkout' };
  console.log(JSON.stringify({ ...provenance, build }, null, 2));
} else {
  process.env.STRLI_AGENT_DISTRIBUTION = '1';
  process.env.STRLI_AGENT_APP_NAME = 'Strli Agent';
  process.env.STRLI_AGENT_COMMAND = 'strli';
  process.env.STRLI_SYSTEM_DEFAULTS_PATH ||= join(
    directory,
    'system-defaults.json',
  );

  const strliEntry = join(root, 'bundle', 'strli.js');
  const entry = existsSync(strliEntry)
    ? strliEntry
    : join(root, 'bundle', 'gemini.js');
  if (!existsSync(entry)) {
    console.error('Build Strli Agent first: make agent');
    process.exitCode = 1;
  } else {
    await import(pathToFileURL(entry).href);
  }
}
