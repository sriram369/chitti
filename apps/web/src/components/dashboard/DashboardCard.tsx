import { type ReactNode, useId } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useMessages } from "gt-react";

export function DashboardCard({
  title,
  action,
  children,
}: {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-5 shadow-sm/5"
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id={titleId} className="font-semibold text-base">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DashboardTime({ at }: { readonly at: string }) {
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const now = useMinuteTimestamp();
  return (
    <time dateTime={at} className="shrink-0 text-muted-foreground text-xs tabular-nums">
      {formatDayAwareTimestamp(at, timestampFormat, Date.parse(now), undefined, m)}
    </time>
  );
}
