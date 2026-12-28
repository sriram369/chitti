import { useAtomValue } from "@effect/atom-react";
import { type ScheduledTask, reportedScheduledRunStatus } from "@t3tools/contracts/scheduledTask";
import { T, useGT, useMessages, Var } from "gt-react";
import { BotIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { isElectron } from "~/env";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useChittiAgents } from "~/state/chittiAgents";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { AgentAvatar } from "../agents/AgentAvatar";
import { openCreateAgent } from "../agents/agentDialogStore";
import { ScheduledRelativeLabel } from "../settings/ScheduledRelativeLabel";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarInset } from "../ui/sidebar";
import { Switch } from "../ui/switch";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AutomationDialogHost } from "./AutomationDialog";
import { agentOf, weekdaysOf } from "./automations.logic";
import { openAutomationDialog } from "./automationStore";
import { AUTOMATION_TEMPLATES, type AutomationTemplate } from "./automationTemplates";
import { useAutomationActions } from "./useAutomationActions";

export function AutomationsPage() {
  const gt = useGT();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const { active, all } = useChittiAgents();
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  );
  const tasks = query.data?.tasks ?? [];
  const noAgents = all !== null && active.length === 0;
  const start = (template: AutomationTemplate | null) =>
    noAgents ? openCreateAgent() : openAutomationDialog({ kind: "new", template });
  return (
    <SidebarInset
      {...workspaceAreaProps("automations", 1, gt`Automations`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <WorkspacePageContainer width="wide">
          <div className="flex min-h-9 flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="font-semibold text-2xl tracking-tight">
                <T>Automations</T>
              </h1>
              <p className="text-muted-foreground text-sm">
                <T>Work your agents do by themselves, at the time you choose.</T>
              </p>
            </div>
            <Button variant="accent" onClick={() => start(null)}>
              <PlusIcon />
              <T>New automation</T>
            </Button>
          </div>
          {query.error === null ? null : (
            <Alert variant="error">
              <AlertDescription>
                {query.error}
                <Button size="sm" variant="outline" className="self-start" onClick={query.refresh}>
                  <T>Try again</T>
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {tasks.length === 0 ? null : (
            <Section title={<T>Yours</T>}>
              <ul className="flex flex-col rounded-3xl bg-card px-5 py-2 shadow-sm/5">
                {tasks.map((task) => (
                  <AutomationRow key={task.id} task={task} timeZone={query.data?.timeZone} />
                ))}
              </ul>
            </Section>
          )}
          <Section title={<T>Ready-made</T>}>
            <ul className="grid gap-4 sm:grid-cols-2">
              {AUTOMATION_TEMPLATES.map((template) => (
                <li key={template.id} className="flex">
                  <TemplateCard
                    template={template}
                    noAgents={noAgents}
                    onUse={() => start(template)}
                  />
                </li>
              ))}
            </ul>
          </Section>
          <p className="text-muted-foreground text-sm">
            <T>
              You can also ask an agent in its chat, such as “Every Monday at 9, tell me what is due
              this week.”
            </T>
          </p>
        </WorkspacePageContainer>
      </div>
      <AutomationDialogHost />
    </SidebarInset>
  );
}

function Section({ title, children }: { readonly title: ReactNode; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h2 id={id} className="font-semibold text-base">
        {title}
      </h2>
      {children}
    </section>
  );
}

function TemplateCard({
  template,
  noAgents,
  onUse,
}: {
  readonly template: AutomationTemplate;
  readonly noAgents: boolean;
  readonly onUse: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { icon: Icon, days, timeOfDay } = template;
  const title = m(template.title);
  const weekdays = weekdaysOf(days);
  return (
    <article className="flex w-full min-w-0 flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm/5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-muted"
        >
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold text-sm">{title}</h3>
          <p className="text-muted-foreground text-sm">{m(template.description)}</p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-muted-foreground text-xs">
          {scheduleLabel(
            {
              type: "fixed_time",
              timeOfDay,
              ...(weekdays === undefined ? {} : { weekdays }),
            },
            timestampFormat,
            undefined,
            undefined,
            m,
          )}
        </span>
        <Button
          size="sm"
          variant="outline"
          aria-label={noAgents ? undefined : gt`Set up ${{ title }}`}
          onClick={onUse}
        >
          {noAgents ? <T>Create an agent first</T> : <T>Set up</T>}
        </Button>
      </div>
    </article>
  );
}

const ownTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;

function AutomationRow({
  task,
  timeZone,
}: {
  readonly task: ScheduledTask;
  readonly timeZone: string | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const { all } = useChittiAgents();
  const actions = useAutomationActions();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const agent = agentOf(task, all ?? []);
  // Its own clock needs no name. A server elsewhere shows which zone the time is in.
  const zone = timeZone === ownTimeZone() ? undefined : timeZone;
  const running = reportedScheduledRunStatus(task) === "running";
  return (
    <li className="flex min-w-0 items-center gap-3 border-border border-t py-3 first:border-t-0">
      {agent === null ? (
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <BotIcon className="size-5" />
        </span>
      ) : (
        <AgentAvatar avatar={agent.avatar} />
      )}
      <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", task.enabled || "opacity-64")}>
        <span className="truncate font-semibold text-sm" dir="auto">
          {task.title}
        </span>
        <span className="text-muted-foreground text-xs">
          {agent === null ? null : `${agent.name} · `}
          {scheduleLabel(task.schedule, timestampFormat, zone, task.nextRunAt, m)}
        </span>
        <AutomationStatus
          task={task}
          archivedAgent={agent?.archivedAt == null ? null : agent.name}
        />
      </div>
      <Menu>
        <MenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`Actions for ${{ name: task.title }}`}
            />
          }
        >
          <EllipsisIcon />
        </MenuTrigger>
        <MenuPopup align="end">
          {task.schedule.type === "webhook" ? null : (
            <MenuItem disabled={running} onClick={() => void actions?.runNow(task, agent)}>
              <T>Run now</T>
            </MenuItem>
          )}
          {task.threadId === null ? null : (
            <MenuItem onClick={() => actions?.openChat(task)}>
              <T>Open chat</T>
            </MenuItem>
          )}
          <MenuItem onClick={() => actions?.edit(task, agent)}>
            <T>Edit</T>
          </MenuItem>
          <MenuItem variant="destructive" onClick={() => void actions?.remove(task)}>
            <T>Delete</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      <Switch
        checked={task.enabled}
        aria-label={gt`${{ title: task.title }} is on`}
        onCheckedChange={(enabled) => void actions?.turn(task, enabled)}
      />
    </li>
  );
}

/** What it is doing, when it runs next, or what went wrong last time. */
function AutomationStatus({
  task,
  archivedAgent,
}: {
  readonly task: ScheduledTask;
  /** The name of the agent it waits for. */
  readonly archivedAgent: string | null;
}) {
  const status = reportedScheduledRunStatus(task);
  if (archivedAgent !== null) {
    return (
      <span className="text-warning-foreground text-xs">
        <T>
          Waits until you restore <Var>{archivedAgent}</Var>
        </T>
      </span>
    );
  }
  if (task.blockedByPolicy !== undefined) {
    return <span className="text-warning-foreground text-xs">{task.blockedByPolicy}</span>;
  }
  return (
    <>
      {status === "failed" && task.lastRunError !== null ? (
        <span className="line-clamp-2 text-destructive-foreground text-xs" dir="auto">
          {task.lastRunError}
        </span>
      ) : null}
      <span className="text-muted-foreground text-xs">
        {status === "running" ? (
          <T>Working on it now</T>
        ) : status === "queued" ? (
          <T>Starts after the current work</T>
        ) : !task.enabled ? (
          <T context="an automation that does not run">Off</T>
        ) : task.nextRunAt === null ? null : (
          <T>
            Next <ScheduledRelativeLabel value={task.nextRunAt} />
          </T>
        )}
      </span>
    </>
  );
}
