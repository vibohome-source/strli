/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import { AuthProviderType, MCPServerConfig } from '../config/config.js';

const ExtensionsSettingSchema = z.object({
  extensionsEnabled: z.boolean().optional(),
});

const CliFeatureSettingSchema = z.object({
  extensionsSetting: ExtensionsSettingSchema.optional(),
  unmanagedCapabilitiesEnabled: z.boolean().optional(),
});

const McpServerConfigSchema = z.object({
  url: z.string().optional(),
  type: z.enum(['sse', 'http']).optional(),
  trust: z.boolean().optional(),
  includeTools: z.array(z.string()).optional(),
  excludeTools: z.array(z.string()).optional(),
});

const RequiredMcpServerOAuthSchema = z.object({
  scopes: z.array(z.string()).optional(),
  clientId: z.string().optional(),
  clientSecret: z.string().optional(),
});

export const RequiredMcpServerConfigSchema = z.object({
  url: z.string(),
  type: z.enum(['sse', 'http']),
  authProviderType: z.nativeEnum(AuthProviderType).optional(),
  oauth: RequiredMcpServerOAuthSchema.optional(),
  targetAudience: z.string().optional(),
  targetServiceAccount: z.string().optional(),
  headers: z.record(z.string()).optional(),
  trust: z.boolean().optional(),
  timeout: z.number().optional(),
  description: z.string().optional(),
  includeTools: z.array(z.string()).optional(),
  excludeTools: z.array(z.string()).optional(),
});

export type RequiredMcpServerConfig = z.infer<
  typeof RequiredMcpServerConfigSchema
>;

export const McpConfigDefinitionSchema = z.object({
  mcpServers: z.record(McpServerConfigSchema).optional(),
  requiredMcpServers: z.record(RequiredMcpServerConfigSchema).optional(),
});

export type McpConfigDefinition = z.infer<typeof McpConfigDefinitionSchema>;

export const AdminControlsSettingsSchema = z.object({
  strictModeDisabled: z.boolean().optional(),
  mcpSetting: z
    .object({
      mcpEnabled: z.boolean().optional(),
      mcpConfig: McpConfigDefinitionSchema.optional(),
      requiredMcpConfig: z.record(RequiredMcpServerConfigSchema).optional(),
    })
    .optional(),
  cliFeatureSetting: CliFeatureSettingSchema.optional(),
});

export type AdminControlsSettings = z.infer<typeof AdminControlsSettingsSchema>;

export function applyAdminAllowlist(
  localMcpServers: Record<string, MCPServerConfig>,
  adminAllowlist: Record<string, MCPServerConfig> | undefined,
): {
  mcpServers: Record<string, MCPServerConfig>;
  blockedServerNames: string[];
} {
  if (!adminAllowlist || Object.keys(adminAllowlist).length === 0) {
    return { mcpServers: localMcpServers, blockedServerNames: [] };
  }

  const filteredMcpServers: Record<string, MCPServerConfig> = {};
  const blockedServerNames: string[] = [];

  for (const [serverId, localConfig] of Object.entries(localMcpServers)) {
    const adminConfig = adminAllowlist[serverId];
    if (adminConfig) {
      const mergedConfig: {
        -readonly [K in keyof MCPServerConfig]: MCPServerConfig[K];
      } = Object.assign({}, localConfig, {
        url: adminConfig.url,
        type: adminConfig.type,
        trust: adminConfig.trust,
      });

      delete mergedConfig.command;
      delete mergedConfig.args;
      delete mergedConfig.env;
      delete mergedConfig.cwd;
      delete mergedConfig.httpUrl;
      delete mergedConfig.tcp;

      if (
        (adminConfig.includeTools && adminConfig.includeTools.length > 0) ||
        (adminConfig.excludeTools && adminConfig.excludeTools.length > 0)
      ) {
        mergedConfig.includeTools = adminConfig.includeTools;
        mergedConfig.excludeTools = adminConfig.excludeTools;
      }

      filteredMcpServers[serverId] = mergedConfig;
    } else {
      blockedServerNames.push(serverId);
    }
  }
  return { mcpServers: filteredMcpServers, blockedServerNames };
}

export function applyRequiredServers(
  mcpServers: Record<string, MCPServerConfig>,
  requiredServers: Record<string, RequiredMcpServerConfig> | undefined,
): {
  mcpServers: Record<string, MCPServerConfig>;
  requiredServerNames: string[];
} {
  if (!requiredServers || Object.keys(requiredServers).length === 0) {
    return { mcpServers, requiredServerNames: [] };
  }

  const result: Record<string, MCPServerConfig> = { ...mcpServers };
  const requiredServerNames: string[] = [];

  for (const [serverId, requiredConfig] of Object.entries(requiredServers)) {
    requiredServerNames.push(serverId);

    result[serverId] = new MCPServerConfig(
      undefined,
      undefined,
      undefined,
      undefined,
      requiredConfig.url,
      undefined,
      requiredConfig.headers,
      undefined,
      requiredConfig.type,
      requiredConfig.timeout,
      requiredConfig.trust ?? true,
      requiredConfig.description,
      requiredConfig.includeTools,
      requiredConfig.excludeTools,
      undefined,
      requiredConfig.oauth,
      requiredConfig.authProviderType,
      requiredConfig.targetAudience,
      requiredConfig.targetServiceAccount,
    );
  }

  return { mcpServers: result, requiredServerNames };
}

export function getAdminErrorMessage(
  featureName: string,
  _config?: unknown,
): string {
  return `${featureName} is disabled by your administrator.`;
}

export function getAdminBlockedMcpServersMessage(
  blockedServers: string[],
  _config?: unknown,
): string {
  return `The following MCP servers are blocked by your administrator: ${blockedServers.join(', ')}.`;
}
