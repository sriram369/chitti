import { T, useGT, useLocale } from "gt-react";
import type { ReactNode } from "react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { SidebarInset } from "../ui/sidebar";
import { Skeleton } from "../ui/skeleton";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { formatCount, formatTokens } from "@t3tools/shared/usageFormat";
import { DashboardChats } from "./DashboardChats";
import { NeedsYou } from "./NeedsYou";
import { useDashboard } from "./useDashboard";
import { useWaitingAppChanges } from "~/state/chittiApps";
import { useCrmSuggestions } from "~/state/chittiCrm";
import { useWaitingMailDrafts } from "~/state/chittiMail";
import { useWaitingWorkflows } from "./useWaitingWorkflows";
import { useWeekUsage, WeekUsageCard } from "./WeekUsage";

function StatTile({
  label,
  value,
  period,
}: {
  readonly label: ReactNode;
  /** Null while it loads. */
  readonly value: string | null;
  readonly period: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-3xl bg-card p-5 shadow-sm/5">
      <dt className="truncate text-muted-foreground text-xs">{label}</dt>
      <dd className="flex h-9 items-center font-semibold text-3xl tracking-tight">
        {value ?? <Skeleton className="h-7 w-16" />}
      </dd>
      <dd className="truncate text-muted-foreground text-xs">{period}</dd>
    </div>
  );
}

export function DashboardPage() {
  const gt = useGT();
  const locale = useLocale();
  const { waiting, working, finished } = useDashboard();
  const workflows = useWaitingWorkflows();
  const { suggestions } = useCrmSuggestions();
  const drafts = useWaitingMailDrafts();
  const appChanges = useWaitingAppChanges();
  const usage = useWeekUsage();
  return (
    <SidebarInset
      {...workspaceAreaProps("dashboard", 1, gt`Dashboard`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <WorkspacePageContainer width="wide">
          <h1 className="font-semibold text-2xl tracking-tight">
            <T>Dashboard</T>
          </h1>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
            <StatTile
              label={<T>Needs you</T>}
              value={formatCount(
                waiting.length +
                  appChanges.length +
                  workflows.length +
                  suggestions.length +
                  drafts.length,
                locale,
              )}
              period={<T>now</T>}
            />
            <StatTile
              label={<T>Working</T>}
              value={formatCount(working.length, locale)}
              period={<T>now</T>}
            />
            <StatTile
              label={<T>Chats finished</T>}
              value={formatCount(finished.length, locale)}
              period={<T>last 7 days</T>}
            />
            {usage === null || usage.merged?.totalTokens === 0 ? null : (
              <StatTile
                label={<T>Tokens used</T>}
                value={
                  usage.merged === null ? null : formatTokens(usage.merged.totalTokens, locale)
                }
                period={<T>last 7 days</T>}
              />
            )}
          </dl>
          <NeedsYou
            waiting={waiting}
            appChanges={appChanges}
            workflows={workflows}
            suggestions={suggestions}
            drafts={drafts}
          />
          {working.length === 0 ? null : <DashboardChats title={<T>Working</T>} chats={working} />}
          {finished.length === 0 ? null : (
            <DashboardChats title={<T>Finished in the last 7 days</T>} chats={finished} />
          )}
          {usage === null ? null : <WeekUsageCard usage={usage} />}
        </WorkspacePageContainer>
      </div>
    </SidebarInset>
  );
}
