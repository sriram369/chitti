import type { ProviderApprovalAppRequest } from "@t3tools/contracts/providerPolicy";
import { T, useGT } from "gt-react";
import type { ReactNode } from "react";

import { APPS } from "./appCatalog";

export function AppChangeTitle({
  logo,
  title,
}: {
  readonly logo: ReactNode;
  readonly title: string;
}) {
  return (
    <p className="flex min-w-0 items-center gap-2 font-medium text-sm">
      {logo === undefined ? null : (
        <span aria-hidden className="shrink-0">
          {logo}
        </span>
      )}
      <span className="min-w-0 select-text wrap-anywhere">{title}</span>
    </p>
  );
}

export function AppChangeRows({ rows }: { readonly rows: ProviderApprovalAppRequest["rows"] }) {
  const gt = useGT();
  return rows.length === 0 ? null : (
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
  );
}

/** What an agent asks to do in an app of the person's Claude account. */
export function AppRequest({ request }: { readonly request: ProviderApprovalAppRequest }) {
  const app = APPS.find(({ name }) => name === request.app);
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <AppChangeTitle logo={app?.logo} title={`${request.app}: ${request.title}`} />
      <AppChangeRows rows={request.rows} />
    </div>
  );
}
