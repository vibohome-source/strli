/**
 * @license
 * Copyright 2026 strliOS contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import * as crypto from 'node:crypto';
import * as childProcess from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import process from 'node:process';
import semver from 'semver';
import { getVersion } from '@google/gemini-cli-core';

export const DEFAULT_STRLI_UPDATE_BASE_URL = 'https://zx.strli.com';
export const DEFAULT_GITHUB_RELEASES_API =
  'https://api.github.com/repos/vibohome-source/strli/releases/latest';
export const UPDATE_CHECK_TIMEOUT_MS = 3000;
export const UPDATE_DOWNLOAD_TIMEOUT_MS = 120000;

export type StrliUpdateSource = 'strlios' | 'github';

export type StrliInstallMode =
  | 'tarball-writable'
  | 'tarball-readonly'
  | 'deb-managed'
  | 'source-checkout';

export interface StrliInstallContext {
  mode: StrliInstallMode;
  installRoot: string | null;
}

export interface StrliReleaseArtifact {
  filename: string;
  version: string;
  size_bytes?: number;
  size_human?: string;
  updated_at?: string;
  sha256: string;
  url: string;
}

export interface StrliReleasesPayload {
  os_version?: string;
  agent_version?: string;
  agent?: {
    deb_core?: StrliReleaseArtifact | null;
    deb_core_arm64?: StrliReleaseArtifact | null;
    deb_desktop?: StrliReleaseArtifact | null;
    tarball?: StrliReleaseArtifact | null;
    tarball_arm64?: StrliReleaseArtifact | null;
    darwin_arm64?: StrliReleaseArtifact | null;
    darwin_x64?: StrliReleaseArtifact | null;
    sha256sums_url?: string | null;
    install_script_url?: string | null;
  };
}

export interface ResolvedUpdateArtifact {
  filename: string;
  version: string;
  sizeBytes?: number;
  sizeHuman?: string;
  updatedAt?: string;
  sha256: string;
  downloadUrl: string;
}

export interface StrliUpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  latestDisplayVersion: string;
  hasUpdate: boolean;
  source: StrliUpdateSource;
  baseUrl: string;
  artifact: ResolvedUpdateArtifact | null;
  installContext: StrliInstallContext;
  manualCommand?: string;
}

export interface CheckStrliUpdateOptions {
  source?: StrliUpdateSource;
  baseUrl?: string;
  timeoutMs?: number;
  platform?: NodeJS.Platform;
  arch?: string;
  fetchFn?: typeof fetch;
  installContext?: StrliInstallContext;
  currentVersion?: string;
}

export interface ApplyStrliUpdateOptions {
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  execFileSyncFn?: typeof childProcess.execFileSync;
  nodeExecPath?: string;
}

export interface StrliUpdateApplyResult {
  previousVersion: string;
  newVersion: string;
  installRoot: string;
  preservedBundledNode: boolean;
}

const IPV4_OR_LOCAL_HOST_RE =
  /^(?:\d{1,3}(?:\.\d{1,3}){3}|localhost)(?::\d+)?(?:\/.*)?$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readStringProp(
  obj: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = obj[key];
  return typeof value === 'string' ? value : undefined;
}

function readNumberProp(
  obj: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = obj[key];
  return typeof value === 'number' ? value : undefined;
}

function toReleaseArtifact(value: unknown): StrliReleaseArtifact | null {
  if (!isRecord(value)) {
    return null;
  }
  const filename = readStringProp(value, 'filename') ?? '';
  const version = readStringProp(value, 'version') ?? '';
  const url = readStringProp(value, 'url') ?? '';
  if (!filename || !version || !url) {
    return null;
  }
  return {
    filename,
    version,
    url,
    sha256: readStringProp(value, 'sha256') ?? '',
    size_bytes: readNumberProp(value, 'size_bytes'),
    size_human: readStringProp(value, 'size_human'),
    updated_at: readStringProp(value, 'updated_at'),
  };
}

function parseReleasesPayload(raw: unknown): StrliReleasesPayload {
  if (!isRecord(raw)) {
    return {};
  }
  const rawAgentValue = raw['agent'];
  const rawAgent = isRecord(rawAgentValue) ? rawAgentValue : undefined;
  return {
    os_version: readStringProp(raw, 'os_version'),
    agent_version: readStringProp(raw, 'agent_version'),
    agent: rawAgent
      ? {
          deb_core: toReleaseArtifact(rawAgent['deb_core']),
          deb_core_arm64: toReleaseArtifact(rawAgent['deb_core_arm64']),
          deb_desktop: toReleaseArtifact(rawAgent['deb_desktop']),
          tarball: toReleaseArtifact(rawAgent['tarball']),
          tarball_arm64: toReleaseArtifact(rawAgent['tarball_arm64']),
          darwin_arm64: toReleaseArtifact(rawAgent['darwin_arm64']),
          darwin_x64: toReleaseArtifact(rawAgent['darwin_x64']),
          sha256sums_url: readStringProp(rawAgent, 'sha256sums_url') ?? null,
          install_script_url:
            readStringProp(rawAgent, 'install_script_url') ?? null,
        }
      : undefined,
  };
}

function parseGitHubReleasePayload(raw: unknown): GitHubReleaseResponse {
  if (!isRecord(raw)) {
    return {};
  }
  const rawAssets = Array.isArray(raw['assets']) ? raw['assets'] : [];
  const assets: GitHubAsset[] = rawAssets.filter(isRecord).map((asset) => ({
    name: asset['name'],
    browser_download_url: asset['browser_download_url'],
    size: asset['size'],
    updated_at: asset['updated_at'],
  }));
  return {
    tag_name: raw['tag_name'],
    assets,
  };
}

export function resolveUpdateBaseUrl(overrideBaseUrl?: string): string {
  const candidate =
    overrideBaseUrl?.trim() ||
    process.env['STRLI_UPDATE_BASE_URL']?.trim() ||
    process.env['STRLI_SERVER']?.trim() ||
    DEFAULT_STRLI_UPDATE_BASE_URL;

  if (/^https?:\/\//i.test(candidate)) {
    return candidate.replace(/\/+$/, '');
  }

  const scheme =
    IPV4_OR_LOCAL_HOST_RE.test(candidate) || /:\d+(?:\/|$)/.test(candidate)
      ? 'http'
      : 'https';
  return `${scheme}://${candidate}`.replace(/\/+$/, '');
}

function splitStrliVersion(raw: string): {
  baseSemver: string | null;
  debRevTokens: number[];
} {
  const cleaned = raw.trim().replace(/^v/i, '');
  const tildeIdx = cleaned.indexOf('~');
  const basePart = tildeIdx >= 0 ? cleaned.slice(0, tildeIdx) : cleaned;
  const revPart = tildeIdx >= 0 ? cleaned.slice(tildeIdx + 1) : '';

  const valid = semver.valid(basePart);
  const baseSemver = valid ?? semver.coerce(basePart)?.version ?? null;

  // An installed tarball's build-info.json records "0.6.0" while the package
  // filename carries "0.6.0~strli1"; treat a bare base version as revision [1]
  // so 0.6.0 and 0.6.0~strli1 compare equal rather than triggering a loop.
  if (!revPart) {
    return { baseSemver, debRevTokens: [1] };
  }

  const numericMatches = revPart.match(/\d+/g);
  const debRevTokens = numericMatches
    ? numericMatches.map((token) => Number.parseInt(token, 10))
    : [1];
  return { baseSemver, debRevTokens };
}

export function compareStrliVersions(
  current: string,
  candidate: string,
): number {
  const left = splitStrliVersion(current);
  const right = splitStrliVersion(candidate);

  if (left.baseSemver && right.baseSemver) {
    const baseCmp = semver.compare(left.baseSemver, right.baseSemver);
    if (baseCmp !== 0) {
      return baseCmp;
    }
  } else {
    const normalizedCurrent = current.trim().replace(/^v/i, '');
    const normalizedCandidate = candidate.trim().replace(/^v/i, '');
    if (normalizedCurrent !== normalizedCandidate) {
      return normalizedCurrent.localeCompare(normalizedCandidate, undefined, {
        numeric: true,
      });
    }
    return 0;
  }

  const maxLen = Math.max(left.debRevTokens.length, right.debRevTokens.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = left.debRevTokens[i] ?? 0;
    const b = right.debRevTokens[i] ?? 0;
    if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

function resolveInstallRoot(options?: {
  systemDefaultsPath?: string;
  argv1?: string;
}): string | null {
  const sysDefaults =
    options?.systemDefaultsPath ?? process.env['STRLI_SYSTEM_DEFAULTS_PATH'];
  if (sysDefaults?.trim()) {
    const resolvedDefaults = path.resolve(sysDefaults.trim());
    // <installRoot>/strli/system-defaults.json -> <installRoot>
    return path.dirname(path.dirname(resolvedDefaults));
  }

  const rawArgv1 = options?.argv1 ?? process.argv[1];
  if (!rawArgv1) {
    return null;
  }

  let resolvedArgv1: string;
  try {
    resolvedArgv1 = fs.realpathSync(rawArgv1);
  } catch {
    resolvedArgv1 = path.resolve(rawArgv1);
  }

  const normalized = resolvedArgv1.replace(/\\/g, '/');
  if (
    normalized.endsWith('/bundle/strli.js') ||
    normalized.endsWith('/strli/launcher.mjs')
  ) {
    return path.dirname(path.dirname(resolvedArgv1));
  }

  return null;
}

export function detectInstallContext(options?: {
  systemDefaultsPath?: string;
  argv1?: string;
}): StrliInstallContext {
  const installRoot = resolveInstallRoot(options);
  if (!installRoot) {
    return { mode: 'source-checkout', installRoot: null };
  }

  if (
    fs.existsSync(path.join(installRoot, '.git')) ||
    fs.existsSync(path.join(installRoot, 'packages', 'cli'))
  ) {
    return { mode: 'source-checkout', installRoot };
  }

  if (path.resolve(installRoot) === '/usr/lib/strli-agent') {
    return { mode: 'deb-managed', installRoot };
  }

  try {
    fs.accessSync(installRoot, fs.constants.W_OK);
    fs.accessSync(path.dirname(installRoot), fs.constants.W_OK);
    return { mode: 'tarball-writable', installRoot };
  } catch {
    return { mode: 'tarball-readonly', installRoot };
  }
}

export async function getCurrentStrliVersion(
  installRoot?: string | null,
): Promise<string> {
  if (installRoot) {
    const buildInfoPath = path.join(installRoot, 'strli', 'build-info.json');
    try {
      const raw = fs.readFileSync(buildInfoPath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      const version = isRecord(parsed)
        ? readStringProp(parsed, 'version')?.trim()
        : undefined;
      if (version) {
        return version;
      }
    } catch {
      // Fall through to package.json check.
    }

    const pkgPath = path.join(installRoot, 'package.json');
    try {
      const raw = fs.readFileSync(pkgPath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (
        isRecord(parsed) &&
        readStringProp(parsed, 'name') === '@strlios/agent'
      ) {
        const version = readStringProp(parsed, 'version')?.trim();
        if (version) {
          return version;
        }
      }
    } catch {
      // Fall through to core version helper.
    }
  }

  return getVersion();
}

export function selectPlatformArtifact(
  releases: StrliReleasesPayload,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): StrliReleaseArtifact | null {
  const agent = releases.agent;
  if (!agent) {
    return null;
  }

  if (platform === 'linux' && arch === 'x64') {
    return agent.tarball ?? null;
  }
  if (platform === 'linux' && arch === 'arm64') {
    return agent.tarball_arm64 ?? null;
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return agent.darwin_arm64 ?? null;
  }
  if (platform === 'darwin' && arch === 'x64') {
    return agent.darwin_x64 ?? null;
  }
  return null;
}

function getManualCommand(
  mode: StrliInstallMode,
  baseUrl: string,
): string | undefined {
  switch (mode) {
    case 'source-checkout':
      return 'git pull && make agent';
    case 'deb-managed':
      return `curl -fsSL ${baseUrl}/strlios/install.sh | sudo bash`;
    case 'tarball-readonly':
      return 'sudo strli update';
    case 'tarball-writable':
      return undefined;
    default:
      return undefined;
  }
}

function normalizeSemverVersion(version: string): string {
  const cleaned = version.trim().replace(/^v/i, '');
  const basePart = cleaned.split('~', 1)[0];
  return semver.valid(basePart) ?? semver.coerce(basePart)?.version ?? basePart;
}

interface GitHubAsset {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
  updated_at?: unknown;
}

interface GitHubReleaseResponse {
  tag_name?: unknown;
  assets?: GitHubAsset[];
}

function getGitHubAssetPattern(
  platform: NodeJS.Platform,
  arch: string,
): RegExp | null {
  if (platform === 'linux' && arch === 'x64') {
    return /^strli-agent-.*(?:linux-x64|amd64)\.tar\.gz$/i;
  }
  if (platform === 'linux' && arch === 'arm64') {
    return /^strli-agent-.*(?:linux-arm64|arm64)\.tar\.gz$/i;
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return /^strli-agent-.*darwin-arm64\.tar\.gz$/i;
  }
  if (platform === 'darwin' && arch === 'x64') {
    return /^strli-agent-.*darwin-x64\.tar\.gz$/i;
  }
  return null;
}

function parseSha256Sums(content: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*([a-fA-F0-9]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (!match) {
      continue;
    }
    const digest = match[1].toLowerCase();
    const filename = path.posix.basename(match[2].trim().replace(/^\.\//, ''));
    map.set(filename, digest);
  }
  return map;
}

async function fetchFromStrlios(
  baseUrl: string,
  timeoutMs: number,
  platform: NodeJS.Platform,
  arch: string,
  fetchFn: typeof fetch,
): Promise<{
  latestVersion: string;
  latestDisplayVersion: string;
  artifact: ResolvedUpdateArtifact | null;
}> {
  const response = await fetchFn(`${baseUrl}/api/strlios/releases`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(
      `查询更新源失败: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const rawJson: unknown = await response.json();
  const payload = parseReleasesPayload(rawJson);
  const rawArtifact = selectPlatformArtifact(payload, platform, arch);
  const rawVersion = rawArtifact?.version || payload.agent_version || '0.0.0';
  const latestVersion = normalizeSemverVersion(rawVersion);
  const latestDisplayVersion = rawArtifact?.version || latestVersion;

  let artifact: ResolvedUpdateArtifact | null = null;
  if (rawArtifact?.url) {
    const downloadUrl = new URL(rawArtifact.url, `${baseUrl}/`).toString();
    artifact = {
      filename: rawArtifact.filename,
      version: rawArtifact.version,
      sizeBytes: rawArtifact.size_bytes,
      sizeHuman: rawArtifact.size_human,
      updatedAt: rawArtifact.updated_at,
      sha256: (rawArtifact.sha256 || '').trim().toLowerCase(),
      downloadUrl,
    };
  }

  return { latestVersion, latestDisplayVersion, artifact };
}

async function fetchFromGitHub(
  timeoutMs: number,
  platform: NodeJS.Platform,
  arch: string,
  fetchFn: typeof fetch,
): Promise<{
  latestVersion: string;
  latestDisplayVersion: string;
  artifact: ResolvedUpdateArtifact | null;
}> {
  const response = await fetchFn(DEFAULT_GITHUB_RELEASES_API, {
    method: 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Strli-Agent',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(
      `查询 GitHub Releases 失败: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const rawJson: unknown = await response.json();
  const payload = parseGitHubReleasePayload(rawJson);
  const tagName =
    typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
  const latestVersion = normalizeSemverVersion(tagName || '0.0.0');
  const assets = Array.isArray(payload.assets) ? payload.assets : [];

  const pattern = getGitHubAssetPattern(platform, arch);
  const matchedAsset = pattern
    ? assets.find(
        (asset) =>
          typeof asset.name === 'string' &&
          pattern.test(asset.name) &&
          typeof asset.browser_download_url === 'string',
      )
    : undefined;

  let sha256 = '';
  const sumsAsset = assets.find(
    (asset) =>
      typeof asset.name === 'string' &&
      /SHA256SUMS/i.test(asset.name) &&
      typeof asset.browser_download_url === 'string',
  );
  if (
    matchedAsset &&
    typeof matchedAsset.name === 'string' &&
    sumsAsset &&
    typeof sumsAsset.browser_download_url === 'string'
  ) {
    const sumsResp = await fetchFn(sumsAsset.browser_download_url, {
      method: 'GET',
      headers: { 'User-Agent': 'Strli-Agent' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (sumsResp.ok) {
      const sumsMap = parseSha256Sums(await sumsResp.text());
      sha256 = sumsMap.get(matchedAsset.name) ?? '';
    }
  }

  const artifact: ResolvedUpdateArtifact | null =
    matchedAsset &&
    typeof matchedAsset.name === 'string' &&
    typeof matchedAsset.browser_download_url === 'string'
      ? {
          filename: matchedAsset.name,
          version: latestVersion,
          sizeBytes:
            typeof matchedAsset.size === 'number'
              ? matchedAsset.size
              : undefined,
          updatedAt:
            typeof matchedAsset.updated_at === 'string'
              ? matchedAsset.updated_at.slice(0, 10)
              : undefined,
          sha256,
          downloadUrl: matchedAsset.browser_download_url,
        }
      : null;

  return {
    latestVersion,
    latestDisplayVersion: latestVersion,
    artifact,
  };
}

export async function checkStrliUpdate(
  options: CheckStrliUpdateOptions = {},
): Promise<StrliUpdateCheckResult> {
  const source: StrliUpdateSource = options.source ?? 'strlios';
  const baseUrl =
    source === 'github'
      ? DEFAULT_GITHUB_RELEASES_API
      : resolveUpdateBaseUrl(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? UPDATE_CHECK_TIMEOUT_MS;
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const fetchFn = options.fetchFn ?? fetch;
  const installContext = options.installContext ?? detectInstallContext();
  const currentVersion =
    options.currentVersion ??
    (await getCurrentStrliVersion(installContext.installRoot));

  const remote =
    source === 'github'
      ? await fetchFromGitHub(timeoutMs, platform, arch, fetchFn)
      : await fetchFromStrlios(baseUrl, timeoutMs, platform, arch, fetchFn);

  const compareTarget =
    remote.artifact?.version ||
    remote.latestDisplayVersion ||
    remote.latestVersion;
  const hasUpdate =
    Boolean(compareTarget) &&
    compareStrliVersions(currentVersion, compareTarget) < 0;

  return {
    currentVersion,
    latestVersion: remote.latestVersion,
    latestDisplayVersion: remote.latestDisplayVersion,
    hasUpdate,
    source,
    baseUrl,
    artifact: remote.artifact,
    installContext,
    manualCommand: getManualCommand(
      installContext.mode,
      source === 'github' ? DEFAULT_STRLI_UPDATE_BASE_URL : baseUrl,
    ),
  };
}

async function downloadAndVerifySha256(
  url: string,
  destPath: string,
  expectedSha256: string,
  timeoutMs: number,
  fetchFn: typeof fetch,
): Promise<void> {
  const response = await fetchFn(url, {
    method: 'GET',
    headers: { 'User-Agent': 'Strli-Agent' },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok || !response.body) {
    throw new Error(
      `下载更新包失败: HTTP ${response.status} ${response.statusText}`,
    );
  }

  const hasher = crypto.createHash('sha256');
  const fileHandle = await fs.promises.open(destPath, 'w', 0o600);
  const reader = response.body.getReader();

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }
      hasher.update(value);
      await fileHandle.write(value, 0, value.byteLength);
    }
  } finally {
    await fileHandle.close();
  }

  const actualSha256 = hasher.digest('hex').toLowerCase();
  if (actualSha256 !== expectedSha256.toLowerCase()) {
    throw new Error(
      `更新包 SHA-256 校验失败: 预期 ${expectedSha256}，实际 ${actualSha256}`,
    );
  }
}

function locateExtractedRoot(stageDir: string): string {
  const candidates = [path.join(stageDir, 'strli-agent'), stageDir];
  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, 'strli', 'launcher.mjs')) &&
      fs.existsSync(path.join(candidate, 'bundle', 'strli.js'))
    ) {
      return candidate;
    }
  }
  throw new Error(
    '更新包目录结构不完整，缺少 strli/launcher.mjs 或 bundle/strli.js。',
  );
}

export async function applyStrliUpdate(
  checkResult: StrliUpdateCheckResult,
  options: ApplyStrliUpdateOptions = {},
): Promise<StrliUpdateApplyResult> {
  const { installContext, artifact } = checkResult;
  if (
    installContext.mode !== 'tarball-writable' ||
    !installContext.installRoot
  ) {
    throw new Error(
      `当前安装方式 (${installContext.mode}) 不支持在应用内原地覆盖，请使用: ${checkResult.manualCommand ?? 'install.sh'}`,
    );
  }

  if (!artifact?.downloadUrl) {
    throw new Error('未找到适用于当前系统的更新压缩包。');
  }
  if (!/^[a-f0-9]{64}$/i.test(artifact.sha256)) {
    throw new Error('服务器未提供有效的 SHA-256 校验值，已拒绝安装以策安全。');
  }

  const installRoot = path.resolve(installContext.installRoot);
  const parentDir = path.dirname(installRoot);
  const uniqueSuffix = `${process.pid}-${Date.now()}`;
  const archivePath = path.join(
    parentDir,
    `.strli-agent-download-${uniqueSuffix}.tar.gz`,
  );
  const stageDir = path.join(parentDir, `.strli-agent-stage-${uniqueSuffix}`);
  const backupDir = path.join(parentDir, `.strli-agent-backup-${uniqueSuffix}`);

  const fetchFn = options.fetchFn ?? fetch;
  const execFileSyncFn = options.execFileSyncFn ?? childProcess.execFileSync;
  const timeoutMs = options.timeoutMs ?? UPDATE_DOWNLOAD_TIMEOUT_MS;
  const nodeExecPath = options.nodeExecPath ?? process.execPath;

  let preservedBundledNode = false;
  let movedExistingToBackup = false;

  try {
    await downloadAndVerifySha256(
      artifact.downloadUrl,
      archivePath,
      artifact.sha256,
      timeoutMs,
      fetchFn,
    );

    fs.mkdirSync(stageDir, { recursive: true });
    const tarArgs = [
      ...(process.getuid?.() === 0 && process.platform === 'linux'
        ? ['--no-same-owner']
        : []),
      '-xzf',
      archivePath,
      '-C',
      stageDir,
    ];
    execFileSyncFn('tar', tarArgs, { stdio: 'pipe' });

    const extractedRoot = locateExtractedRoot(stageDir);

    const existingNodeDir = path.join(installRoot, 'node');
    const stagedNodeDir = path.join(extractedRoot, 'node');
    if (fs.existsSync(existingNodeDir) && !fs.existsSync(stagedNodeDir)) {
      fs.cpSync(existingNodeDir, stagedNodeDir, {
        recursive: true,
        verbatimSymlinks: true,
      });
      preservedBundledNode = true;
    }

    const versionOutput = execFileSyncFn(
      nodeExecPath,
      [path.join(extractedRoot, 'strli', 'launcher.mjs'), '--version'],
      {
        encoding: 'utf8',
        timeout: 15000,
        env: {
          ...process.env,
          STRLI_SYSTEM_DEFAULTS_PATH: path.join(
            extractedRoot,
            'strli',
            'system-defaults.json',
          ),
        },
      },
    ).trim();

    if (!versionOutput) {
      throw new Error('新版本预检 (--version) 未返回有效版本号。');
    }

    fs.renameSync(installRoot, backupDir);
    movedExistingToBackup = true;

    try {
      fs.renameSync(extractedRoot, installRoot);
    } catch (swapError) {
      try {
        fs.renameSync(backupDir, installRoot);
        movedExistingToBackup = false;
      } catch (rollbackError) {
        const rollbackMessage =
          rollbackError instanceof Error
            ? rollbackError.message
            : String(rollbackError);
        const swapMessage =
          swapError instanceof Error ? swapError.message : String(swapError);
        throw new Error(
          `目录切换失败 (${swapMessage})，且回滚失败 (${rollbackMessage})；旧版本备份保留在 ${backupDir}`,
        );
      }
      const swapMessage =
        swapError instanceof Error ? swapError.message : String(swapError);
      throw new Error(`目录切换失败，已自动回滚至原版本: ${swapMessage}`);
    }

    return {
      previousVersion: checkResult.currentVersion,
      newVersion: versionOutput || checkResult.latestVersion,
      installRoot,
      preservedBundledNode,
    };
  } finally {
    fs.rmSync(archivePath, { force: true });
    fs.rmSync(stageDir, { recursive: true, force: true });
    if (movedExistingToBackup && fs.existsSync(installRoot)) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }
  }
}
