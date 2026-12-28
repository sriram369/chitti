import { useAtomValue } from "@effect/atom-react";
import { AuthProvidersManageScope, AuthSettingsWriteScope } from "@t3tools/contracts/auth";
import { type ChittiClaudeAppId, ChittiMcpAppId } from "@t3tools/contracts/chittiApps";
import { Link } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { T, useGT, Var } from "gt-react";
import { CheckIcon, CopyIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useId, useState } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { ensureLocalApi } from "~/localApi";
import { useChittiAgents } from "~/state/chittiAgents";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { useMcpSignInDialog } from "../chat/McpSignInDialog";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { type App, appNamed } from "./appCatalog";
import { appServer, newAppServer, newAppServerName } from "./apps.logic";
import { closeAppDialog, openAppDialog, useAppStore } from "./appStore";
import { useAppActions, useAppSettings, useGitHub, isClaudeApp, useClaudeApps } from "./useApps";

const isMcpApp = Schema.is(ChittiMcpAppId);
const CLAUDE_APPS_PAGE = "https://claude.ai/customize/connectors";
const GITHUB_TOOL_PAGE = "https://cli.github.com";

const openPage = (url: string) =>
  void ensureLocalApi()
    .shell.openExternal(url)
    .catch(() => undefined);

export function AppDialogHost({ onClosed }: { readonly onClosed?: () => void }) {
  const dialog = useAppStore((state) => state.dialog);
  const app = dialog === null ? null : appNamed(dialog.app);
  const signIn = useMcpSignInDialog(useAppSignIn(app));
  return (
    <>
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) closeAppDialog();
        }}
        onOpenChangeComplete={(open) => {
          if (!open) onClosed?.();
        }}
      >
        <DialogPopup className="max-w-lg">
          {app === null || dialog === null ? null : dialog.kind === "manage" ? (
            <ManageApp app={app} />
          ) : isClaudeApp(app.id) ? (
            <ConnectClaudeApp app={app} id={app.id} />
          ) : app.id === "github" ? (
            <ConnectGitHub app={app} />
          ) : (
            <ConnectApp
              app={app}
              onConnect={() => {
                void signIn.begin();
                closeAppDialog();
              }}
            />
          )}
        </DialogPopup>
      </Dialog>
      {signIn.dialog}
    </>
  );
}

/** Saves the app where it is new, then has the person approve it in their browser. */
function useAppSignIn(app: App | null) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const settings = useAppSettings();
  const quiet = { reportFailure: false };
  const save = useAtomCommand(serverEnvironment.updateSettings, quiet);
  const start = useAtomCommand(serverEnvironment.mcpGatewaySignInStart, quiet);
  const complete = useAtomCommand(serverEnvironment.mcpGatewaySignInComplete, quiet);
  const cancel = useAtomCommand(serverEnvironment.mcpGatewaySignInCancel, quiet);
  const id = app?.id;
  if (environmentId === null || settings === null || app === null || !isMcpApp(id)) return null;
  const saved = appServer(settings, id);
  const server = saved?.name ?? newAppServerName(settings, id);
  return {
    environmentId,
    server: app.name,
    start: async () => {
      if (saved?.config.enabled !== true) {
        const config = { ...(saved?.config ?? newAppServer(id)), enabled: true };
        const stored = await save({
          environmentId,
          input: { patch: { mcpServers: { [server]: config } } },
        });
        if (stored._tag === "Failure") return AsyncResult.failure<never, unknown>(stored.cause);
      }
      return start({ environmentId, input: { server } });
    },
    complete: (returned: { readonly callbackUrl?: string }) =>
      complete({ environmentId, input: { server, ...returned } }),
    cancel: (authorizationUrl: string) =>
      cancel({ environmentId, input: { server, authorizationUrl } }),
  };
}

function Points({ children }: { readonly children: ReactNode }) {
  return <ul className="flex flex-col gap-2.5 text-sm">{children}</ul>;
}

function Point({
  note = false,
  children,
}: {
  /** Something to know, not a promise. */
  readonly note?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex gap-2.5">
      {note ? (
        <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      ) : (
        <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success-foreground" />
      )}
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function AppHeader({ app, children }: { readonly app: App; readonly children: ReactNode }) {
  const gt = useGT();
  return (
    <DialogHeader>
      <DialogTitle>{gt`Connect ${{ name: app.name }}`}</DialogTitle>
      <DialogDescription>{children}</DialogDescription>
    </DialogHeader>
  );
}

function CancelButton() {
  return (
    <Button variant="outline" onClick={closeAppDialog}>
      <T>Cancel</T>
    </Button>
  );
}

function ConnectApp({ app, onConnect }: { readonly app: App; readonly onConnect: () => void }) {
  return (
    <>
      <AppHeader app={app}>
        <T>
          <Var>{app.name}</Var> opens in your browser. Approve there, and you are done.
        </T>
      </AppHeader>
      <DialogPanel>
        <Points>
          <Point>
            <T>The connection is kept on this computer. Chitti has no servers and sees nothing.</T>
          </Point>
          <Point>
            <T>Agents ask you before they change, post or delete anything.</T>
          </Point>
          <Point note>
            <T>What agents read goes to the AI they run on, such as Claude or ChatGPT.</T>
          </Point>
          <Point>
            <T>You can disconnect at any time.</T>
          </Point>
        </Points>
      </DialogPanel>
      <DialogFooter variant="bare">
        <CancelButton />
        <Button onClick={onConnect}>
          <T>Connect</T>
        </Button>
      </DialogFooter>
    </>
  );
}

function ConnectClaudeApp({ app, id }: { readonly app: App; readonly id: ChittiClaudeAppId }) {
  const claude = useClaudeApps(true);
  const status =
    claude.data === null
      ? null
      : claude.data.connected.includes(id)
        ? "connected"
        : claude.data.signedIn
          ? "not_connected"
          : "no_claude";
  const actions = useAppActions();
  const [saving, setSaving] = useState(false);
  const refresh = useEffectEvent(() => {
    if (!claude.isPending && status !== "connected") claude.refresh();
  });
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- the person connects it in their browser, so coming back to this window is when the answer may have changed
  useEffect(() => {
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const turnOn = async () => {
    setSaving(true);
    const worked = await actions?.turnOnClaudeApps(app.name);
    setSaving(false);
    if (worked === true) openAppDialog({ kind: "manage", app: app.id });
  };
  return (
    <>
      <AppHeader app={app}>
        <T>It works through your Claude account, so agents that run on Claude can use it.</T>
      </AppHeader>
      <DialogPanel>
        <div className="grid gap-5">
          <Points>
            <Point>
              {id === "gmail" ? (
                <T>The connection stays in your Claude account. You need no code or password.</T>
              ) : (
                <T>
                  The connection stays in your Claude account. Chitti reads your calendar through it
                  to show it to you, and keeps no copy.
                </T>
              )}
            </Point>
            <Point>
              {id === "gmail" ? (
                <T>
                  Before an agent sends an email, you see who gets it and all of what it says. It
                  goes out only when you allow it.
                </T>
              ) : (
                <T>Agents ask you before they add, change or cancel anything.</T>
              )}
            </Point>
            {id === "gmail" ? (
              <Point note>
                <T>Agents can read your emails. What they read goes to Claude.</T>
              </Point>
            ) : null}
            <Point note>
              <T>Other apps you connected in Claude come along, with the same rule.</T>
            </Point>
          </Points>
          {claude.error !== null ? (
            <p role="alert" className="text-destructive-foreground text-sm">
              {claude.error}
            </p>
          ) : status === null ? (
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <Spinner size="sm" aria-hidden />
              <T>Looking in your Claude account…</T>
            </p>
          ) : status === "connected" ? (
            <p className="rounded-2xl bg-muted p-4 text-sm">
              <T>
                <Var>{app.name}</Var> is connected in your Claude account.
              </T>
            </p>
          ) : status === "no_claude" ? (
            <p className="rounded-2xl bg-muted p-4 text-sm">
              <T>Sign in to Claude in Chitti first. Then come back here.</T>
            </p>
          ) : (
            <ol className="flex list-inside list-decimal flex-col gap-1.5 rounded-2xl bg-muted p-4 text-sm">
              <li>
                <T>Open Claude and press the + beside Connectors.</T>
              </li>
              <li>
                <T>
                  Choose <Var>{app.name}</Var>, press Connect and approve.
                </T>
              </li>
              <li>
                <T>Come back here. Chitti looks again by itself.</T>
              </li>
            </ol>
          )}
        </div>
      </DialogPanel>
      <DialogFooter variant="bare">
        <CancelButton />
        {status === "connected" ? (
          <Button disabled={saving} onClick={() => void turnOn()}>
            <T>Let my agents use it</T>
          </Button>
        ) : status === "no_claude" ? (
          <Button render={<Link to="/settings/providers" onClick={closeAppDialog} />}>
            <T>Sign in to Claude</T>
          </Button>
        ) : (
          <>
            {claude.error !== null || status === "not_connected" ? (
              <Button variant="outline" disabled={claude.isPending} onClick={claude.refresh}>
                {claude.isPending ? <Spinner size="sm" aria-hidden /> : null}
                <T>Check again</T>
              </Button>
            ) : null}
            {status === "not_connected" ? (
              <Button onClick={() => openPage(CLAUDE_APPS_PAGE)}>
                <ExternalLinkIcon aria-hidden />
                <T>Open Claude</T>
              </Button>
            ) : null}
          </>
        )}
      </DialogFooter>
    </>
  );
}

function ConnectGitHub({ app }: { readonly app: App }) {
  const github = useGitHub();
  const [signingIn, setSigningIn] = useState(false);
  if (signingIn) {
    return (
      <GitHubCode
        app={app}
        onDone={() => {
          github.refresh();
          openAppDialog({ kind: "manage", app: app.id });
        }}
      />
    );
  }
  return (
    <>
      <AppHeader app={app}>
        <T>GitHub opens in your browser. Type a short code there, and you are done.</T>
      </AppHeader>
      <DialogPanel>
        <div className="grid gap-5">
          <Points>
            <Point>
              <T>GitHub's own tool keeps the sign-in on this computer. Chitti sees nothing.</T>
            </Point>
            <Point>
              <T>Agents work on GitHub as you, in the repositories you can open.</T>
            </Point>
            <Point note>
              <T>An agent with full access can change things there without asking you first.</T>
            </Point>
          </Points>
          {github.installed ? null : (
            <ol className="flex list-inside list-decimal flex-col gap-1.5 rounded-2xl bg-muted p-4 text-sm">
              <li>
                <T>Get GitHub's own tool. It is free. Open what you downloaded and install it.</T>
              </li>
              <li>
                <T>Come back here and press Check again.</T>
              </li>
            </ol>
          )}
        </div>
      </DialogPanel>
      <DialogFooter variant="bare">
        <CancelButton />
        {github.installed ? (
          <Button onClick={() => setSigningIn(true)}>
            <T>Connect</T>
          </Button>
        ) : (
          <>
            <Button variant="outline" disabled={github.checking} onClick={github.refresh}>
              {github.checking ? <Spinner size="sm" aria-hidden /> : null}
              <T>Check again</T>
            </Button>
            <Button onClick={() => openPage(GITHUB_TOOL_PAGE)}>
              <ExternalLinkIcon aria-hidden />
              <T>Get GitHub's tool</T>
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

function GitHubCode({ app, onDone }: { readonly app: App; readonly onDone: () => void }) {
  const gt = useGT();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const attempt = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiAppsGitHubSignIn({ environmentId, input: {} }),
  );
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const step = attempt.data?.step ?? null;
  const code = attempt.data?.step === "code" ? attempt.data : null;
  const finished = useEffectEvent(() => {
    toastManager.add({ type: "success", title: gt`GitHub is connected` });
    onDone();
  });
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- the person finishes on GitHub's page, and the server says when
  useEffect(() => {
    if (step === "done") finished();
  }, [step]);
  const failed = step === "failed" || attempt.error !== null;
  return (
    <>
      <AppHeader app={app}>
        <T>Type this code on GitHub's page and approve. Chitti finishes by itself.</T>
      </AppHeader>
      <DialogPanel>
        {failed ? (
          <p role="alert" className="text-destructive-foreground text-sm">
            <T>GitHub was not connected.</T>
          </p>
        ) : code !== null ? (
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted p-4">
              <output className="select-text font-mono font-semibold text-2xl tracking-widest">
                {code.code}
              </output>
              <Button size="sm" variant="outline" onClick={() => copyToClipboard(code.code)}>
                {isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                {isCopied ? <T>Copied</T> : <T>Copy</T>}
              </Button>
            </div>
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <Spinner size="sm" aria-hidden />
              <T>Waiting for you on GitHub…</T>
            </p>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-muted-foreground text-sm">
            <Spinner size="sm" aria-hidden />
            <T>Getting your code…</T>
          </p>
        )}
      </DialogPanel>
      <DialogFooter variant="bare">
        <CancelButton />
        {failed ? (
          <Button onClick={attempt.refresh}>
            <T>Try again</T>
          </Button>
        ) : (
          <Button
            disabled={code === null}
            onClick={() => {
              if (code === null) return;
              copyToClipboard(code.code);
              openPage(code.url);
            }}
          >
            <ExternalLinkIcon aria-hidden />
            <T>Copy and open GitHub</T>
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

function ManageApp({ app }: { readonly app: App }) {
  const github = useGitHub();
  const actions = useAppActions();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const mayDisconnect = useEnvironmentScope(
    environmentId,
    app.id === "github" ? AuthProvidersManageScope : AuthSettingsWriteScope,
  );
  const [disconnecting, setDisconnecting] = useState(false);
  const disconnect = async () => {
    setDisconnecting(true);
    const gone = await actions?.disconnect(app.id);
    setDisconnecting(false);
    if (gone === true) closeAppDialog();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{app.name}</DialogTitle>
        <DialogDescription>
          {app.id === "github" ? (
            github.account === undefined ? (
              <T>Agents work on GitHub as you.</T>
            ) : (
              <T>
                Agents work on GitHub as <Var>{github.account}</Var>.
              </T>
            )
          ) : (
            <T>Agents read freely. They ask you before they send, change or delete anything.</T>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {app.id === "github" ? (
          <p className="text-sm">
            <T>
              Every agent on this computer can use it. One with full access can change things there
              without asking you first.
            </T>
          </p>
        ) : (
          <div className="grid gap-4">
            <AgentChoices app={app} />
            {isClaudeApp(app.id) ? (
              <p className="text-muted-foreground text-sm">
                <T>This counts for every app in your Claude account, not only this one.</T>
              </p>
            ) : null}
          </div>
        )}
      </DialogPanel>
      <DialogFooter variant="bare">
        <Button
          variant="destructive-outline"
          disabled={disconnecting || !mayDisconnect}
          onClick={() => void disconnect()}
        >
          <T>Disconnect</T>
        </Button>
        <Button onClick={closeAppDialog}>
          <T>Done</T>
        </Button>
      </DialogFooter>
    </>
  );
}

/** Which agents may use the app. */
function AgentChoices({ app }: { readonly app: App }) {
  const { active } = useChittiAgents();
  const actions = useAppActions();
  const titleId = useId();
  const agents = active.flatMap((agent) =>
    agent.projectId === null ? [] : [{ agent, projectId: agent.projectId }],
  );
  if (actions === null) return null;
  if (agents.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        <T>You have no agents yet. Each new one can use it.</T>
      </p>
    );
  }
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h3 id={titleId} className="font-medium text-sm">
        <T>Who can use it</T>
      </h3>
      <ul className="flex flex-col">
        {agents.map(({ agent, projectId }) => (
          <li
            key={agent.id}
            className="flex min-w-0 items-center gap-3 border-border border-t py-2.5 first:border-t-0"
          >
            <AgentAvatar avatar={agent.avatar} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium text-sm" dir="auto">
                {agent.name}
              </span>
              <span className="truncate text-muted-foreground text-xs" dir="auto">
                {agent.designation}
              </span>
            </div>
            <Switch
              checked={actions.agentUses(app.id, projectId)}
              aria-label={agent.name}
              onCheckedChange={(enabled) =>
                void actions.setAgentUses(app.id, projectId, agent.name, enabled)
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
