import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ChittiAppChange } from "@t3tools/contracts/chittiApps";
import { appChangeRows } from "@t3tools/shared/appChangeRows";
import { T, useGT } from "gt-react";
import { type ReactNode, useState } from "react";

import { useWaitingAppChanges } from "~/state/chittiApps";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { Button } from "../ui/button";
import { appNamed } from "./appCatalog";
import { AppChangeRows, AppChangeTitle } from "./AppChangeRows";
import { useAppActions } from "./useApps";

/** All of what an agent wants to change in an app, with the person's answer. */
export function AppChangeItem({
  change,
  children,
}: {
  readonly change: ChittiAppChange;
  /** More buttons after the answers. */
  readonly children?: ReactNode;
}) {
  const actions = useAppActions();
  const environmentId = usePrimaryEnvironmentId();
  const mayAnswer = useAtomValue(
    serverEnvironment.chittiAppsAllowChange.permissionAtom(environmentId),
  );
  const [answering, setAnswering] = useState(false);
  const app = appNamed(change.app);
  const answer = async (act: "allow" | "decline") => {
    if (actions === null) return;
    setAnswering(true);
    await actions[act](change);
    setAnswering(false);
  };
  return (
    <>
      <AppChangeTitle logo={app.logo} title={`${app.name}: ${change.title}`} />
      <AppChangeRows rows={appChangeRows(change.arguments).filter(({ label }) => label !== "")} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={answering || !mayAnswer} onClick={() => void answer("allow")}>
          <T>Allow</T>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={answering || !mayAnswer}
          onClick={() => void answer("decline")}
        >
          <T>Don't allow</T>
        </Button>
        {children}
      </div>
    </>
  );
}

/** What this chat's agent waits to change, above where the person writes. */
export function ThreadAppChanges({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const changes = useWaitingAppChanges().filter(
    ({ threadId }) =>
      threadRef?.environmentId === environmentId && threadRef?.threadId === threadId,
  );
  if (changes.length === 0) return null;
  return (
    <div className="mb-2 flex max-h-96 flex-col gap-2 overflow-auto">
      {changes.map((change) => (
        <section
          key={change.id}
          aria-label={gt`Waits for your answer: ${{ title: change.title }}`}
          className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <AppChangeItem change={change} />
        </section>
      ))}
    </div>
  );
}
