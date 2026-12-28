import { Link, useLocation } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import {
  HourglassIcon,
  BlocksIcon,
  BotIcon,
  ChartNoAxesColumnIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  ContactRoundIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  MailIcon,
  MessagesSquareIcon,
  SettingsIcon,
  WorkflowIcon,
} from "lucide-react";

import { isElectron } from "../env";
import { useHiddenNavigationEntries } from "../hooks/useHiddenNavigationEntries";
import { cn } from "../lib/utils";
import { useCrmSuggestions } from "../state/chittiCrm";
import { useWaitingMailDrafts } from "../state/chittiMail";
import { hasMcpFailuresAtom } from "../state/presentation";
import { useSomethingNeedsYou } from "./dashboard/useDashboard";
import { Button } from "./ui/button";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";
import { useSidebarMobile } from "./ui/sidebar";
import { useWorkflowEnvironmentIds } from "./workflows/useWorkflowEnvironmentIds";

export type AppSection = "agents" | "threads";

type RailTarget =
  | "/agents"
  | "/dashboard"
  | "/"
  | "/automations"
  | "/apps"
  | "/workflows"
  | "/usage"
  | "/crm"
  | "/email"
  | "/calendar"
  | "/coming-soon"
  | "/settings";

function RailLink({
  to,
  label,
  icon: Icon,
  active,
  attention,
}: {
  readonly to: RailTarget;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly active: boolean;
  /** Why the entry carries a dot. Null for none. */
  readonly attention?: string | null;
}) {
  const { isMobile, setOpenMobile } = useSidebarMobile();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          size="rail"
          variant={active ? "outline" : "ghost-muted"}
          className="[-webkit-app-region:no-drag]"
          aria-label={label}
          aria-description={attention ?? undefined}
          aria-current={active ? "page" : undefined}
          // The section's own list stays open on a phone so the person can pick from it.
          onClick={() => {
            if (isMobile && to !== "/agents" && to !== "/") setOpenMobile(false);
          }}
          render={<Link to={to} />}
        />
      }
      label={label}
      side="right"
    >
      <Icon />
      <span className="w-full truncate text-center">{label}</span>
      {attention ? (
        <span
          aria-hidden
          className="absolute top-1.5 right-4 size-2 rounded-full bg-warning ring-2 ring-background"
        />
      ) : null}
    </SharedTooltipTrigger>
  );
}

/** The app's sections. Beside the sidebar on a wide window, inside its sheet on a phone. */
export function AppRail({
  section,
  className,
}: {
  readonly section: AppSection;
  readonly className?: string;
}) {
  const gt = useGT();
  const pathname = useLocation({ select: (location) => location.pathname });
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const somethingNeedsYou = useSomethingNeedsYou();
  const { suggestions } = useCrmSuggestions();
  const waitingDrafts = useWaitingMailDrafts();
  const hasWorkflows = useWorkflowEnvironmentIds().length > 0;
  const [hiddenEntries] = useHiddenNavigationEntries();
  const onPage = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const onOwnPage = [
    "/dashboard",
    "/automations",
    "/apps",
    "/workflows",
    "/usage",
    "/crm",
    "/email",
    "/calendar",
    "/coming-soon",
    "/settings",
  ].some(onPage);
  return (
    <nav
      aria-label={gt`Main`}
      className={cn(
        "relative z-20 h-full w-18 shrink-0 flex-col items-center gap-1 bg-background pt-(--workspace-topbar-height) pb-2 surface-grain",
        isElectron && "drag-region",
        className,
      )}
    >
      {/* A short window scrolls the sections, so Settings always stays in reach. */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-0.5 [scrollbar-width:none]">
        <RailLink
          to="/agents"
          label={gt`Agents`}
          icon={BotIcon}
          active={!onOwnPage && section === "agents"}
        />
        <RailLink
          to="/dashboard"
          label={gt`Dashboard`}
          icon={LayoutDashboardIcon}
          active={onPage("/dashboard")}
          attention={somethingNeedsYou ? gt`Something needs you` : null}
        />
        <RailLink
          to="/"
          label={gt`Threads`}
          icon={MessagesSquareIcon}
          active={!onOwnPage && section === "threads"}
        />
        <RailLink
          to="/automations"
          label={gt`Automations`}
          icon={CalendarClockIcon}
          active={onPage("/automations")}
        />
        <RailLink to="/apps" label={gt`Apps`} icon={BlocksIcon} active={onPage("/apps")} />
        {/* Off until someone who writes scripts turns them on in Labs. */}
        {hasWorkflows ? (
          <RailLink
            to="/workflows"
            label={gt`Workflows`}
            icon={WorkflowIcon}
            active={onPage("/workflows")}
          />
        ) : null}
        {hiddenEntries.includes("usage") ? null : (
          <RailLink
            to="/usage"
            label={gt`Usage`}
            icon={ChartNoAxesColumnIcon}
            active={onPage("/usage")}
          />
        )}
        <RailLink
          to="/crm"
          label={gt({ context: "customer relationship management" })`CRM`}
          icon={ContactRoundIcon}
          active={onPage("/crm")}
          attention={suggestions.length > 0 ? gt`An agent suggests a change` : null}
        />
        <RailLink
          to="/email"
          label={gt`Email`}
          icon={MailIcon}
          active={onPage("/email")}
          attention={waitingDrafts.length > 0 ? gt`A draft waits for you` : null}
        />
        <RailLink
          to="/calendar"
          label={gt`Calendar`}
          icon={CalendarDaysIcon}
          active={onPage("/calendar")}
        />
        <RailLink
          to="/coming-soon"
          label={gt`Soon`}
          icon={HourglassIcon}
          active={onPage("/coming-soon")}
        />
      </div>
      <div className="shrink-0">
        <RailLink
          to="/settings"
          label={gt`Settings`}
          icon={SettingsIcon}
          active={onPage("/settings")}
          attention={hasMcpFailures ? gt`A tool needs attention` : null}
        />
      </div>
    </nav>
  );
}
