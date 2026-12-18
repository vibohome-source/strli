/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as childProcess from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyStrliUpdate,
  checkStrliUpdate,
  compareStrliVersions,
  detectInstallContext,
  getCurrentStrliVersion,
  resolveUpdateBaseUrl,
  selectPlatformArtifact,
  type StrliReleasesPayload,
} from './strliUpdater.js';

function createTarGzBuffer(
  files: Record<string, string>,
  topDir = 'strli-agent',
): { buffer: Buffer; sha256: string } {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'strli-tar-build-'));
  try {
    const rootDir = path.join(workDir, topDir);
    for (const [relPath, content] of Object.entries(files)) {
      const target = path.join(rootDir, relPath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
    }
    const tarPath = path.join(workDir, 'out.tar.gz');
    childProcess.execFileSync('tar', ['-czf', tarPath, '-C', workDir, topDir]);
    const buffer = fs.readFileSync(tarPath);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    return { buffer, sha256 };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

describe('strliUpdater', () => {
  const tempDirs: string[] = [];

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('resolveUpdateBaseUrl', () => {
    it('defaults to https://zx.strli.com', () => {
      vi.stubEnv('STRLI_UPDATE_BASE_URL', '');
      vi.stubEnv('STRLI_SERVER', '');
      expect(resolveUpdateBaseUrl()).toBe('https://zx.strli.com');
    });

    it('uses override > STRLI_UPDATE_BASE_URL > STRLI_SERVER', () => {
      vi.stubEnv('STRLI_UPDATE_BASE_URL', 'https://env.example.com/');
      vi.stubEnv('STRLI_SERVER', 'mirror.strli.com');
      expect(resolveUpdateBaseUrl('http://127.0.0.1:8080/')).toBe(
        'http://127.0.0.1:8080',
      );
      expect(resolveUpdateBaseUrl()).toBe('https://env.example.com');

      vi.stubEnv('STRLI_UPDATE_BASE_URL', '');
      expect(resolveUpdateBaseUrl()).toBe('https://mirror.strli.com');

      vi.stubEnv('STRLI_SERVER', '127.0.0.1');
      expect(resolveUpdateBaseUrl()).toBe('http://127.0.0.1');
    });
  });

  describe('compareStrliVersions', () => {
    it('treats 0.6.0 and 0.6.0~strli1 as equal to prevent self-update loops', () => {
      expect(compareStrliVersions('0.6.0', '0.6.0~strli1')).toBe(0);
      expect(compareStrliVersions('0.6.0~strli1', '0.6.0')).toBe(0);
    });

    it('orders revision bumps and higher semver versions properly', () => {
      expect(compareStrliVersions('0.5.14', '0.6.0~strli1')).toBe(-1);
      expect(compareStrliVersions('0.6.0', '0.6.0~strli2')).toBe(-1);
      expect(compareStrliVersions('0.6.0~strli1', '0.6.0~strli2')).toBe(-1);
      expect(compareStrliVersions('0.6.0', '0.6.1~strli1')).toBe(-1);
      expect(compareStrliVersions('0.6.1', '0.6.0~strli9')).toBe(1);
    });
  });

  describe('selectPlatformArtifact', () => {
    const payload: StrliReleasesPayload = {
      agent: {
        tarball: {
          filename: 'strli-agent_0.6.1~strli1_amd64.tar.gz',
          version: '0.6.1~strli1',
          sha256: 'a'.repeat(64),
          url: '/static/packages/strli-agent_0.6.1~strli1_amd64.tar.gz',
        },
        tarball_arm64: {
          filename: 'strli-agent_0.6.1~strli1_arm64.tar.gz',
          version: '0.6.1~strli1',
          sha256: 'b'.repeat(64),
          url: '/static/packages/strli-agent_0.6.1~strli1_arm64.tar.gz',
        },
        darwin_arm64: {
          filename: 'strli-agent_0.6.1~strli1_darwin-arm64.tar.gz',
          version: '0.6.1~strli1',
          sha256: 'c'.repeat(64),
          url: '/static/packages/strli-agent_0.6.1~strli1_darwin-arm64.tar.gz',
        },
        darwin_x64: {
          filename: 'strli-agent_0.6.1~strli1_darwin-x64.tar.gz',
          version: '0.6.1~strli1',
          sha256: 'd'.repeat(64),
          url: '/static/packages/strli-agent_0.6.1~strli1_darwin-x64.tar.gz',
        },
      },
    };

    it('matches each supported OS/architecture', () => {
      expect(
        selectPlatformArtifact(payload, 'linux', 'x64')?.filename,
      ).toContain('amd64');
      expect(
        selectPlatformArtifact(payload, 'linux', 'arm64')?.filename,
      ).toContain('arm64');
      expect(
        selectPlatformArtifact(payload, 'darwin', 'arm64')?.filename,
      ).toContain('darwin-arm64');
      expect(
        selectPlatformArtifact(payload, 'darwin', 'x64')?.filename,
      ).toContain('darwin-x64');
      expect(selectPlatformArtifact(payload, 'win32', 'x64')).toBeNull();
    });
  });

  describe('detectInstallContext and getCurrentStrliVersion', () => {
    it('detects source-checkout when .git or packages/cli is present', () => {
      const root = makeTempDir('strli-src-');
      fs.mkdirSync(path.join(root, '.git'));
      fs.mkdirSync(path.join(root, 'strli'));
      fs.writeFileSync(path.join(root, 'strli', 'system-defaults.json'), '{}');

      const ctx = detectInstallContext({
        systemDefaultsPath: path.join(root, 'strli', 'system-defaults.json'),
      });
      expect(ctx.mode).toBe('source-checkout');
    });

    it('detects deb-managed for /usr/lib/strli-agent', () => {
      const ctx = detectInstallContext({
        systemDefaultsPath: '/usr/lib/strli-agent/strli/system-defaults.json',
      });
      expect(ctx.mode).toBe('deb-managed');
      expect(ctx.installRoot).toBe('/usr/lib/strli-agent');
    });

    it('detects tarball-writable and reads build-info.json version', async () => {
      const parent = makeTempDir('strli-writable-');
      const installRoot = path.join(parent, 'strli-agent');
      fs.mkdirSync(path.join(installRoot, 'strli'), { recursive: true });
      fs.writeFileSync(
        path.join(installRoot, 'strli', 'system-defaults.json'),
        '{}',
      );
      fs.writeFileSync(
        path.join(installRoot, 'strli', 'build-info.json'),
        JSON.stringify({ version: '0.5.14' }),
      );

      const ctx = detectInstallContext({
        systemDefaultsPath: path.join(
          installRoot,
          'strli',
          'system-defaults.json',
        ),
      });
      expect(ctx.mode).toBe('tarball-writable');
      expect(await getCurrentStrliVersion(ctx.installRoot)).toBe('0.5.14');
    });
  });

  describe('checkStrliUpdate', () => {
    it('queries strlios API and detects newer platform release', async () => {
      const mockFetch = vi.fn(async (url: string | URL | Request) => {
        expect(String(url)).toBe('http://127.0.0.1/api/strlios/releases');
        return new Response(
          JSON.stringify({
            agent_version: '0.6.1',
            agent: {
              tarball: {
                filename: 'strli-agent_0.6.1~strli1_amd64.tar.gz',
                version: '0.6.1~strli1',
                size_human: '11.0 MB',
                sha256: 'e'.repeat(64),
                url: '/static/packages/strli-agent_0.6.1~strli1_amd64.tar.gz',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as unknown as typeof fetch;

      const result = await checkStrliUpdate({
        baseUrl: 'http://127.0.0.1',
        platform: 'linux',
        arch: 'x64',
        currentVersion: '0.6.0',
        installContext: {
          mode: 'tarball-writable',
          installRoot: '/home/user/.local/lib/strli-agent',
        },
        fetchFn: mockFetch,
      });

      expect(result.hasUpdate).toBe(true);
      expect(result.latestVersion).toBe('0.6.1');
      expect(result.latestDisplayVersion).toBe('0.6.1~strli1');
      expect(result.artifact?.downloadUrl).toBe(
        'http://127.0.0.1/static/packages/strli-agent_0.6.1~strli1_amd64.tar.gz',
      );
    });

    it('supports GitHub Releases source with SHA256SUMS', async () => {
      const mockFetch = vi.fn(async (url: string | URL | Request) => {
        const target = String(url);
        if (target.includes('api.github.com')) {
          return new Response(
            JSON.stringify({
              tag_name: 'v0.6.2',
              assets: [
                {
                  name: 'strli-agent-v0.6.2-linux-x64.tar.gz',
                  browser_download_url:
                    'https://github.com/example/strli-agent-v0.6.2-linux-x64.tar.gz',
                  size: 1234,
                },
                {
                  name: 'SHA256SUMS',
                  browser_download_url: 'https://github.com/example/SHA256SUMS',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(
          `${'f'.repeat(64)}  strli-agent-v0.6.2-linux-x64.tar.gz\n`,
          { status: 200 },
        );
      }) as unknown as typeof fetch;

      const result = await checkStrliUpdate({
        source: 'github',
        platform: 'linux',
        arch: 'x64',
        currentVersion: '0.6.0',
        installContext: { mode: 'tarball-readonly', installRoot: '/opt/strli' },
        fetchFn: mockFetch,
      });

      expect(result.hasUpdate).toBe(true);
      expect(result.latestVersion).toBe('0.6.2');
      expect(result.artifact?.sha256).toBe('f'.repeat(64));
      expect(result.manualCommand).toBe('sudo strli update');
    });
  });

  describe('applyStrliUpdate', () => {
    it('downloads, verifies SHA-256, preserves node/, smoke-tests, and swaps atomically', async () => {
      const parent = makeTempDir('strli-apply-');
      const installRoot = path.join(parent, 'strli-agent');
      fs.mkdirSync(path.join(installRoot, 'strli'), { recursive: true });
      fs.mkdirSync(path.join(installRoot, 'bundle'), { recursive: true });
      fs.mkdirSync(path.join(installRoot, 'node', 'bin'), { recursive: true });
      fs.writeFileSync(
        path.join(installRoot, 'strli', 'launcher.mjs'),
        'console.log("0.5.14");\n',
      );
      fs.writeFileSync(path.join(installRoot, 'bundle', 'strli.js'), '// old');
      fs.writeFileSync(
        path.join(installRoot, 'node', 'bin', 'node'),
        'bundled-node-marker',
      );

      const { buffer, sha256 } = createTarGzBuffer({
        'strli/launcher.mjs':
          'import process from "node:process"; console.log("0.6.1");\n',
        'strli/system-defaults.json':
          '{"general":{"enableAutoUpdate":false}}\n',
        'strli/build-info.json': '{"version":"0.6.1"}\n',
        'bundle/strli.js': '// new bundle\n',
      });

      const mockFetch = vi.fn(
        async () => new Response(new Uint8Array(buffer), { status: 200 }),
      ) as unknown as typeof fetch;

      const res = await applyStrliUpdate(
        {
          currentVersion: '0.5.14',
          latestVersion: '0.6.1',
          latestDisplayVersion: '0.6.1~strli1',
          hasUpdate: true,
          source: 'strlios',
          baseUrl: 'http://127.0.0.1',
          artifact: {
            filename: 'strli-agent_0.6.1~strli1_amd64.tar.gz',
            version: '0.6.1~strli1',
            sha256,
            downloadUrl: 'http://127.0.0.1/pkg.tar.gz',
          },
          installContext: { mode: 'tarball-writable', installRoot },
        },
        { fetchFn: mockFetch },
      );

      expect(res.previousVersion).toBe('0.5.14');
      expect(res.newVersion).toBe('0.6.1');
      expect(res.preservedBundledNode).toBe(true);
      expect(
        fs.readFileSync(path.join(installRoot, 'node', 'bin', 'node'), 'utf8'),
      ).toBe('bundled-node-marker');
      expect(
        fs.readFileSync(path.join(installRoot, 'bundle', 'strli.js'), 'utf8'),
      ).toContain('new bundle');
    });

    it('rejects SHA-256 mismatch and leaves existing install intact', async () => {
      const parent = makeTempDir('strli-sha-fail-');
      const installRoot = path.join(parent, 'strli-agent');
      fs.mkdirSync(path.join(installRoot, 'strli'), { recursive: true });
      fs.writeFileSync(path.join(installRoot, 'strli', 'marker.txt'), 'keep');

      const { buffer } = createTarGzBuffer({
        'strli/launcher.mjs': 'console.log("0.6.1");\n',
        'bundle/strli.js': '// new\n',
      });

      const mockFetch = vi.fn(
        async () => new Response(new Uint8Array(buffer), { status: 200 }),
      ) as unknown as typeof fetch;

      await expect(
        applyStrliUpdate(
          {
            currentVersion: '0.5.14',
            latestVersion: '0.6.1',
            latestDisplayVersion: '0.6.1~strli1',
            hasUpdate: true,
            source: 'strlios',
            baseUrl: 'http://127.0.0.1',
            artifact: {
              filename: 'pkg.tar.gz',
              version: '0.6.1~strli1',
              sha256: '0'.repeat(64),
              downloadUrl: 'http://127.0.0.1/pkg.tar.gz',
            },
            installContext: { mode: 'tarball-writable', installRoot },
          },
          { fetchFn: mockFetch },
        ),
      ).rejects.toThrow(/SHA-256/);

      expect(
        fs.readFileSync(path.join(installRoot, 'strli', 'marker.txt'), 'utf8'),
      ).toBe('keep');
    });

    it('aborts and preserves original install if staged smoke test fails', async () => {
      const parent = makeTempDir('strli-smoke-fail-');
      const installRoot = path.join(parent, 'strli-agent');
      fs.mkdirSync(path.join(installRoot, 'strli'), { recursive: true });
      fs.writeFileSync(path.join(installRoot, 'strli', 'marker.txt'), 'keep');

      const { buffer, sha256 } = createTarGzBuffer({
        'strli/launcher.mjs': 'process.exit(2);\n',
        'bundle/strli.js': '// broken\n',
      });

      const mockFetch = vi.fn(
        async () => new Response(new Uint8Array(buffer), { status: 200 }),
      ) as unknown as typeof fetch;

      await expect(
        applyStrliUpdate(
          {
            currentVersion: '0.5.14',
            latestVersion: '0.6.1',
            latestDisplayVersion: '0.6.1~strli1',
            hasUpdate: true,
            source: 'strlios',
            baseUrl: 'http://127.0.0.1',
            artifact: {
              filename: 'pkg.tar.gz',
              version: '0.6.1~strli1',
              sha256,
              downloadUrl: 'http://127.0.0.1/pkg.tar.gz',
            },
            installContext: { mode: 'tarball-writable', installRoot },
          },
          { fetchFn: mockFetch },
        ),
      ).rejects.toThrow();

      expect(
        fs.readFileSync(path.join(installRoot, 'strli', 'marker.txt'), 'utf8'),
      ).toBe('keep');
    });
  });
});
