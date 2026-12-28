import type { McpServerConfig } from "@t3tools/contracts/agentTools";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { CHITTI_MCP_APPS, chittiAppAt, type ChittiMcpAppId } from "@t3tools/contracts/chittiApps";
import type { ServerSettings } from "@t3tools/contracts/settings";

type AppSettings = Pick<
  ServerSettings,
  "enableAgentConnectedApps" | "mcpServers" | "projectSettingsOverrides"
>;

/** The saved connection to an app, whatever it is called there. */
export function appServer(
  { mcpServers }: Pick<ServerSettings, "mcpServers">,
  app: ChittiMcpAppId,
): { readonly name: string; readonly config: McpServerConfig } | null {
  const found = Object.entries(mcpServers).find(
    ([, { transport }]) => transport.type === "http" && chittiAppAt(transport.url) === app,
  );
  return found === undefined ? null : { name: found[0], config: found[1] };
}

/** A name for a new connection that no other tool has. */
export const newAppServerName = (
  { mcpServers }: Pick<ServerSettings, "mcpServers">,
  app: ChittiMcpAppId,
) => (Object.hasOwn(mcpServers, app) ? `${app}-app` : app);

export const newAppServer = (app: ChittiMcpAppId): McpServerConfig => ({
  enabled: true,
  transport: { type: "http", url: CHITTI_MCP_APPS[app].url, headers: [] },
});

export const agentUsesServer = (
  { mcpServers, projectSettingsOverrides }: AppSettings,
  name: string,
  projectId: ProjectId,
) =>
  projectSettingsOverrides[projectId]?.mcpServers?.[name]?.enabled ??
  mcpServers[name]?.enabled ??
  false;

export const agentUsesAccountApps = (
  { enableAgentConnectedApps, projectSettingsOverrides }: AppSettings,
  projectId: ProjectId,
) => projectSettingsOverrides[projectId]?.enableAgentConnectedApps ?? enableAgentConnectedApps;

/** Whether any agent may use the account's apps. */
export const usesAccountApps = ({
  enableAgentConnectedApps,
  projectSettingsOverrides,
}: AppSettings) =>
  enableAgentConnectedApps ||
  Object.values(projectSettingsOverrides).some(
    (override) => override?.enableAgentConnectedApps === true,
  );

/** The agents and folders with a choice of their own about the account's apps. */
export const withoutAccountAppChoices = ({ projectSettingsOverrides }: AppSettings) =>
  Object.fromEntries(
    Object.entries(projectSettingsOverrides).flatMap(([projectId, override]) => {
      if (override?.enableAgentConnectedApps === undefined) return [];
      const { enableAgentConnectedApps: _, ...rest } = override;
      return [[projectId, rest]];
    }),
  );
