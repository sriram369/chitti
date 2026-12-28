import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import { CheckIcon } from "lucide-react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { Button, InlineButton } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AppDialogHost } from "./AppDialogs";
import { type App, APPS } from "./appCatalog";
import { openAppDialog } from "./appStore";
import { type AppState, isClaudeApp, useAppStates } from "./useApps";

export function AppsPage() {
  const gt = useGT();
  const states = useAppStates();
  return (
    <SidebarInset
      {...workspaceAreaProps("apps", 1, gt`Apps`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <WorkspacePageContainer width="wide">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-semibold text-2xl tracking-tight">
              <T>Apps</T>
            </h1>
            <p className="text-muted-foreground text-sm">
              <T>Let your agents work with the apps you already use.</T>
            </p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {APPS.map((app) => (
              <li key={app.id} className="flex">
                <AppCard app={app} state={states[app.id]} />
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-sm">
            <T>
              To read your inbox in Chitti, use the{" "}
              <InlineButton render={<Link to="/email" />}>Email</InlineButton> page. Another tool
              can be added in{" "}
              <InlineButton render={<Link to="/settings/tools" />}>Settings</InlineButton>.
            </T>
          </p>
        </WorkspacePageContainer>
      </div>
      <AppDialogHost />
    </SidebarInset>
  );
}

function AppCard({ app, state }: { readonly app: App; readonly state: AppState }) {
  const gt = useGT();
  const m = useMessages();
  const { name } = app;
  const off = state.status === "off";
  const signIn = state.status === "sign_in";
  return (
    <article className="flex w-full min-w-0 flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm/5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-muted"
        >
          {app.logo}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-semibold text-sm">{name}</h2>
          <p className="text-muted-foreground text-sm">{m(app.line)}</p>
        </div>
      </div>
      <div className="mt-auto flex min-h-7 items-center justify-between gap-3">
        <AppStatus app={app} state={state} />
        {state.status === "checking" ? null : (
          <Button
            size="sm"
            variant="outline"
            aria-label={
              off
                ? gt`Connect ${{ name }}`
                : signIn
                  ? gt`Sign in to ${{ name }}`
                  : gt`Manage ${{ name }}`
            }
            onClick={() =>
              openAppDialog({ kind: off || signIn ? "connect" : "manage", app: app.id })
            }
          >
            {off ? <T>Connect</T> : signIn ? <T>Sign in</T> : <T>Manage</T>}
          </Button>
        )}
      </div>
    </article>
  );
}

function AppStatus({ app, state }: { readonly app: App; readonly state: AppState }) {
  switch (state.status) {
    case "checking":
      return (
        <span className="text-muted-foreground text-xs">
          <T>Checking…</T>
        </span>
      );
    case "connected":
      return (
        <span className="flex min-w-0 items-center gap-1.5 text-success-foreground text-xs">
          <CheckIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">
            {state.account === undefined ? (
              <T>Connected</T>
            ) : (
              <T>
                Connected as <Var>{state.account}</Var>
              </T>
            )}
          </span>
        </span>
      );
    case "sign_in":
      return (
        <span className="text-warning-foreground text-xs">
          <T>Needs you to sign in</T>
        </span>
      );
    case "unreachable":
      return (
        <span className="text-warning-foreground text-xs">
          <T>Not answering right now</T>
        </span>
      );
    case "off":
      return (
        <span className="text-muted-foreground text-xs">
          {isClaudeApp(app.id) ? (
            <T>Through your Claude account</T>
          ) : (
            <T context="an app that is not connected">Not connected</T>
          )}
        </span>
      );
  }
}
