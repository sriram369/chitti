import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ChittiAppChange } from "@t3tools/contracts/chittiApps";
import { appChangeRows } from "@t3tools/shared/appChangeRows";
import { T, useGT } from "gt-react";
import { type ReactNode, useState } from "react";

import { useWaitingAppChanges } from "~/state/chittiApps";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { Button } from "../ui/button";
import { appNamed } from "./appCatalog";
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
  const gt = useGT();
  const actions = useAppActions();
  const [answering, setAnswering] = useState(false);
  const app = appNamed(change.app);
  const answer = async (act: "allow" | "decline") => {
    if (actions === null) return;
    setAnswering(true);
    await actions[act](change);
    setAnswering(false);
  };
  const rows = appChangeRows(change.arguments).filter(({ label }) => label !== "");
  return (
    <>
      <p className="flex min-w-0 items-center gap-2 font-medium text-sm">
        <span aria-hidden className="shrink-0">
          {app.logo}
        </span>
        <span className="min-w-0 wrap-anywhere">{`${app.name}: ${change.title}`}</span>
      </p>
      {rows.length === 0 ? null : (
        <dl
          tabIndex={0}
          aria-label={gt`What would change`}
          className="grid max-h-64 grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5 overflow-y-auto rounded-2xl bg-background p-3 text-xs"
        >
          {rows.map(({ label, value }, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- the change never alters, and two names may read alike
            <div key={index} className="contents">
              <dt className="max-w-40 text-muted-foreground wrap-anywhere">{label}</dt>
              <dd className="min-w-0 select-text whitespace-pre-wrap wrap-anywhere" dir="auto">
                {value === "" ? (
                  <span className="text-muted-foreground">
                    <T>Empty</T>
                  </span>
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={answering} onClick={() => void answer("allow")}>
          <T>Allow</T>
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={answering}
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
