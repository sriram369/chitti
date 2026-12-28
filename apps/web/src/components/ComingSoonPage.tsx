import { T, useGT } from "gt-react";
import { AppWindowIcon, CloudIcon, type LucideIcon, SmartphoneIcon } from "lucide-react";
import type { ReactNode } from "react";

import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageContainer } from "./WorkspacePageContainer";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

function Upcoming({
  icon: Icon,
  title,
  children,
}: {
  readonly icon: LucideIcon;
  readonly title: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-3xl bg-card p-5 shadow-sm/5">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-muted"
      >
        <Icon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="font-semibold text-sm">{title}</h2>
        <p className="text-muted-foreground text-sm">{children}</p>
      </div>
    </li>
  );
}

export function ComingSoonPage() {
  const gt = useGT();
  return (
    <SidebarInset
      {...workspaceAreaProps("coming-soon", 1, gt`Coming soon`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <WorkspacePageContainer width="wide">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-semibold text-2xl tracking-tight">
              <T>Coming soon</T>
            </h1>
            <p className="text-muted-foreground text-sm">
              <T>What we are working on next. None of it works yet.</T>
            </p>
          </div>
          <ul className="grid gap-4">
            <Upcoming icon={SmartphoneIcon} title={<T>Phone app</T>}>
              <T>Chat with your agents and answer them from your phone.</T>
            </Upcoming>
            <Upcoming icon={CloudIcon} title={<T>Cloud</T>}>
              <T>Your agents keep working while your computer is off.</T>
            </Upcoming>
            <Upcoming icon={AppWindowIcon} title={<T>App Studio</T>}>
              <T>Describe a small app, and your agents build it for you.</T>
            </Upcoming>
          </ul>
        </WorkspacePageContainer>
      </div>
    </SidebarInset>
  );
}
