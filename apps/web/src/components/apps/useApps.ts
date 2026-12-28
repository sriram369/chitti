import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { removeMcpServer } from "@t3tools/client-runtime/tools-settings";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  type ChittiAppChange,
  ChittiClaudeAppId,
  type ChittiMcpAppId,
} from "@t3tools/contracts/chittiApps";
import type { ServerSettingsPatch } from "@t3tools/contracts/settings";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";
import { useGT, useMessages } from "gt-react";

import { requestConfirmDialog } from "~/confirmDialog";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { sourceControlEnvironment } from "~/state/sourceControl";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";
import { type AppId, appNamed } from "./appCatalog";
import {
  agentUsesAccountApps,
  agentUsesServer,
  appServer,
  usesAccountApps,
  withoutAccountAppChoices,
} from "./apps.logic";

export interface AppState {
  readonly status: "checking" | "off" | "connected" | "sign_in" | "unreachable";
  /** Who it is connected as, where the app says so. */
  readonly account?: string | undefined;
}

export const isClaudeApp = Schema.is(ChittiClaudeAppId);

const CHECKING: AppState = { status: "checking" };

const primarySettingsAtom = Atom.make((get) => {
  const environmentId = get(primaryEnvironmentIdAtom);
  return environmentId === null ? null : get(serverEnvironment.settingsValueAtom(environmentId));
}).pipe(Atom.withLabel("web-apps:primary-settings"));

export const useAppSettings = () => useAtomValue(primarySettingsAtom);

export function useClaudeApps(ask: boolean) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useEnvironmentQuery(
    environmentId === null || !ask
      ? null
      : serverEnvironment.chittiAppsClaude({ environmentId, input: {} }),
  );
}

export function useGitHub() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : sourceControlEnvironment.discovery({ environmentId, input: {} }),
  );
  const found = query.data?.sourceControlProviders.find(({ kind }) => kind === "github");
  return {
    checking: query.isPending,
    refresh: query.refresh,
    known: query.data !== null || query.error !== null,
    installed: found?.status === "available",
    signedIn: found?.auth.status === "authenticated",
    account: found === undefined ? undefined : Option.getOrUndefined(found.auth.account),
  };
}

/** How each app stands right now. */
export function useAppStates(): Readonly<Record<AppId, AppState>> {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const settings = useAppSettings();
  const servers = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.mcpGatewayServers({ environmentId, input: {} }),
  );
  const github = useGitHub();
  const claudeOn = settings !== null && usesAccountApps(settings);
  const claude = useClaudeApps(claudeOn);

  const mcpState = (id: ChittiMcpAppId): AppState => {
    if (settings === null) return CHECKING;
    const saved = appServer(settings, id);
    if (saved === null) return { status: "off" };
    if (servers.error !== null) return { status: "unreachable" };
    const server = servers.data?.servers.find(({ name }) => name === saved.name);
    if (server === undefined) return CHECKING;
    if (server.signIn === "signed-in") return { status: "connected" };
    return { status: server.signIn === "signed-out" ? "sign_in" : "unreachable" };
  };
  const claudeState = (id: ChittiClaudeAppId): AppState => {
    if (settings === null) return CHECKING;
    if (!claudeOn) return { status: "off" };
    if (claude.error !== null) return { status: "unreachable" };
    if (claude.data === null) return CHECKING;
    if (!claude.data.signedIn) return { status: "sign_in" };
    // One choice lets agents use them all, so the person may want only one of them.
    return { status: claude.data.connected.includes(id) ? "connected" : "off" };
  };
  return {
    notion: mcpState("notion"),
    linear: mcpState("linear"),
    "google-calendar": claudeState("google-calendar"),
    gmail: claudeState("gmail"),
    github: github.signedIn
      ? { status: "connected", account: github.account }
      : github.known
        ? { status: "off" }
        : CHECKING,
  };
}

export function useAppActions() {
  const gt = useGT();
  const m = useMessages();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const settings = useAppSettings();
  const { refresh: refreshGitHub } = useGitHub();
  const quiet = { reportFailure: false };
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, quiet);
  const signOut = useAtomCommand(serverEnvironment.mcpGatewaySignOut, quiet);
  const gitHubSignOut = useAtomCommand(serverEnvironment.chittiAppsGitHubSignOut, quiet);
  const allowChange = useAtomCommand(serverEnvironment.chittiAppsAllowChange, quiet);
  const declineChange = useAtomCommand(serverEnvironment.chittiAppsDeclineChange, quiet);

  /** Tells the person when it failed. The value is null then. */
  const settled = <A, E>(result: AtomCommandResult<A, E>, title: string) => {
    if (result._tag === "Success") return { value: result.value };
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
    return null;
  };

  if (environmentId === null || settings === null) return null;
  const save = (patch: ServerSettingsPatch) => updateSettings({ environmentId, input: { patch } });

  const removeGitHub = () => {
    const github = settings.sourceControlHosts["github"] as
      | { readonly tokens?: Readonly<Record<string, unknown>> }
      | undefined;
    const token = github?.tokens?.["github.com"];
    return token === undefined || token === ""
      ? gitHubSignOut({ environmentId, input: {} })
      : save({
          sourceControlHosts: { github: { tokens: { ...github?.tokens, "github.com": "" } } },
        });
  };
  const disconnectWarning = (app: AppId, name: string) => {
    switch (app) {
      case "github":
        return gt`Disconnect GitHub? This signs out GitHub's tool on this computer, also for other programs that use it.`;
      case "google-calendar":
      case "gmail":
        return gt`Disconnect ${{ name }}? Agents lose all the apps in your Claude account, such as Google Calendar, Gmail and Drive. The apps stay connected in Claude.`;
      default:
        return gt`Disconnect ${{ name }}? Agents can no longer use it. Nothing in ${{ name }} is deleted.`;
    }
  };

  return {
    agentUses: (app: AppId, projectId: ProjectId): boolean => {
      if (isClaudeApp(app)) return agentUsesAccountApps(settings, projectId);
      if (app === "github") return true;
      const saved = appServer(settings, app);
      return saved !== null && agentUsesServer(settings, saved.name, projectId);
    },
    setAgentUses: async (app: AppId, projectId: ProjectId, name: string, enabled: boolean) => {
      const saved = isClaudeApp(app) || app === "github" ? null : appServer(settings, app);
      const patch: ServerSettingsPatch | null = isClaudeApp(app)
        ? {
            projectSettingsOverrides: {
              [projectId]: {
                ...settings.projectSettingsOverrides[projectId],
                enableAgentConnectedApps: enabled,
              },
            },
          }
        : saved === null
          ? null
          : { setProjectMcpServer: { projectId, name: saved.name, server: { enabled } } };
      if (patch !== null) settled(await save(patch), gt`Could not change ${{ name }}`);
    },
    /** Returns whether it worked. */
    turnOnClaudeApps: async (name: string) => {
      const result = await save({ enableAgentConnectedApps: true });
      return settled(result, gt`Could not connect ${{ name }}`) !== null;
    },
    /** Returns whether it is gone. */
    disconnect: async (app: AppId) => {
      const { name } = appNamed(app);
      const confirmed = await requestConfirmDialog(disconnectWarning(app, name), {
        variant: "destructive",
      });
      if (confirmed !== true) return false;
      const remove = (): Promise<AtomCommandResult<unknown, unknown>> => {
        if (app === "github") return removeGitHub();
        if (isClaudeApp(app)) {
          return save({
            enableAgentConnectedApps: false,
            projectSettingsOverrides: withoutAccountAppChoices(settings),
          });
        }
        const saved = appServer(settings, app);
        if (saved === null) return save({});
        return removeMcpServer(
          saved.name,
          { transport: saved.config.transport },
          { signOut: (input) => signOut({ environmentId, input }), save },
        );
      };
      const done = settled(await remove(), gt`Could not disconnect ${{ name }}`) !== null;
      if (done && app === "github") refreshGitHub();
      return done;
    },
    allow: async (change: ChittiAppChange) => {
      const { name } = appNamed(change.app);
      const done = settled(
        await allowChange({ environmentId, input: { id: change.id } }),
        gt`This did not finish in ${{ name }}`,
      );
      if (done === null) return;
      toastManager.add(
        done.value.outcome === "done"
          ? { type: "success", title: gt`Done in ${{ name }}` }
          : {
              type: "error",
              title: gt`${{ name }} did not accept it`,
              description: gt`The agent knows why and can try again.`,
            },
      );
    },
    decline: async (change: ChittiAppChange) => {
      settled(
        await declineChange({ environmentId, input: { id: change.id } }),
        gt`Could not send your answer`,
      );
    },
  };
}
