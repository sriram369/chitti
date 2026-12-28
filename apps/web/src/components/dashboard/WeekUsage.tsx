import { enumerateDays, formatTokens, makeWindow } from "@t3tools/shared/usageFormat";
import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { Link } from "@tanstack/react-router";
import { T, useLocale } from "gt-react";
import { useState } from "react";

import { useHiddenNavigationEntries } from "~/hooks/useHiddenNavigationEntries";
import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { useUsage } from "~/state/usage";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { readUsagePagePreferences } from "../usage/usagePagePreferences";
import { UsageProviderChart } from "../usage/UsageProviderChart";
import { PROVIDER_PRESENTATION, providersWithUsage } from "../usage/usageProviders";
import { DashboardCard } from "./DashboardCard";

const DAYS = 7;

export interface WeekUsage {
  readonly days: ReadonlyArray<string>;
  /** Null while it loads. */
  readonly merged: MergedUsage | null;
  /** The person has not said yet which agents' session history may be counted. */
  readonly needsAccess: boolean;
}

/** The last seven days as the Usage page counts them, or null when there is nothing to read. */
export function useWeekUsage(): WeekUsage | null {
  const [hiddenEntries] = useHiddenNavigationEntries();
  const [hiddenProviders] = useState(() => new Set(readUsagePagePreferences().hiddenProviders));
  const now = new Date(useMinuteTimestamp());
  const [week, setWeek] = useState(() => makeWindow(DAYS, now));
  const today = makeWindow(DAYS, now);
  if (today.untilDay !== week.untilDay || today.timeZone !== week.timeZone) setWeek(today);
  const { shown, environments } = useUsage(week, null, hiddenProviders);
  const readable = environments.some(
    ({ canReadDiagnostics, error }) => canReadDiagnostics && error === null,
  );
  if (hiddenEntries.includes("usage") || !readable) return null;
  return {
    days: enumerateDays(week.sinceDay, week.untilDay),
    merged: shown?.merged ?? null,
    needsAccess: environments.some(({ accessRequests }) => accessRequests.length > 0),
  };
}

export function WeekUsageCard({
  usage: { days, merged, needsAccess },
}: {
  readonly usage: WeekUsage;
}) {
  const locale = useLocale();
  const providers = merged === null ? [] : providersWithUsage(merged.providers);
  return (
    <DashboardCard
      title={<T>Tokens used in the last 7 days</T>}
      action={
        <Button size="sm" variant="ghost-muted" className="-mr-2" render={<Link to="/usage" />}>
          {needsAccess ? <T>Choose agents</T> : <T>All usage</T>}
        </Button>
      }
    >
      {merged === null ? (
        <Skeleton shape="card" className="h-56 w-full" />
      ) : providers.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {needsAccess ? (
            <T>Choose which agents Chitti may count. It reads their history on this computer.</T>
          ) : (
            <T>No use was counted.</T>
          )}
        </p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {providers.map((provider) => (
              <li key={provider} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="h-0.5 w-3 rounded-full"
                  style={{ backgroundColor: PROVIDER_PRESENTATION[provider].color }}
                />
                <span className="text-muted-foreground">
                  {PROVIDER_PRESENTATION[provider].label}
                </span>
                <span className="font-medium">
                  {formatTokens(
                    merged.providers.find((entry) => entry.provider === provider)?.totalTokens ?? 0,
                    locale,
                  )}
                </span>
              </li>
            ))}
          </ul>
          <UsageProviderChart
            providers={providers}
            days={days}
            daily={merged.daily}
            hours={[]}
            hourly={[]}
            metric="tokens"
            referenceTime={undefined}
            resolution="day"
            timeZone=""
            hour12={false}
          />
        </>
      )}
    </DashboardCard>
  );
}
