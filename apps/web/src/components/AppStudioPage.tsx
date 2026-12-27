import { T, useGT } from "gt-react";
import { AppWindowIcon } from "lucide-react";

import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "./ui/empty";
import { SidebarInset } from "./ui/sidebar";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

export function AppStudioPage() {
  const gt = useGT();
  return (
    <SidebarInset
      {...workspaceAreaProps("app-studio", 1, gt`App Studio`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <AppWindowIcon />
          </EmptyMedia>
          <EmptyTitle>
            <T>App Studio is coming soon</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>Describe a small app, and your agents will build it for you here.</T>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </SidebarInset>
  );
}
