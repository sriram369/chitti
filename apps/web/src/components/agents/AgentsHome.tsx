import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useChittiAgents } from "~/state/chittiAgents";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AgentAvatar } from "./AgentAvatar";
import { openCreateAgent } from "./agentDialogStore";
import { useAgentActions } from "./useAgentActions";

export function AgentsHome() {
  const gt = useGT();
  const { environmentId, all, active, error, refresh } = useChittiAgents();
  return (
    <SidebarInset
      {...workspaceAreaProps("agents", 1, gt`Agents`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      {error !== null ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>
              <T>Your agents could not be loaded</T>
            </EmptyTitle>
            <EmptyDescription>{error}</EmptyDescription>
            <Button className="mt-5" onClick={refresh}>
              <T>Try again</T>
            </Button>
          </EmptyHeader>
        </Empty>
      ) : environmentId === null || all === null ? null : active.length === 0 ? (
        <NoAgents />
      ) : (
        <AgentGrid environmentId={environmentId} agents={active} />
      )}
    </SidebarInset>
  );
}

function NoAgents() {
  return (
    <Empty size="hero" className="flex-1">
      <EmptyHeader className="max-w-md">
        <EmptyMedia>
          <div className="flex items-end -space-x-3">
            <AgentAvatar avatar="square-bars-lilac" size="md" />
            <AgentAvatar avatar="round-happy-lake" size="lg" className="z-10" />
            <AgentAvatar avatar="dome-visor-lime" size="md" />
          </div>
        </EmptyMedia>
        <EmptyTitle>
          <T>Create your first agent</T>
        </EmptyTitle>
        <EmptyDescription>
          <T>Give it a name, a designation and its own instructions, then start a chat.</T>
        </EmptyDescription>
        <Button className="mt-6" variant="accent" onClick={openCreateAgent}>
          <PlusIcon />
          <T>New agent</T>
        </Button>
      </EmptyHeader>
    </Empty>
  );
}

function AgentGrid({
  environmentId,
  agents,
}: {
  readonly environmentId: EnvironmentId;
  readonly agents: ReadonlyArray<ChittiAgent>;
}) {
  const actions = useAgentActions(environmentId);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <WorkspacePageContainer width="wide">
        <div className="flex items-end justify-between gap-4">
          <h1 className="font-semibold text-2xl tracking-tight">
            <T>Agents</T>
          </h1>
          <Button variant="accent" onClick={openCreateAgent}>
            <PlusIcon />
            <T>New agent</T>
          </Button>
        </div>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-4">
          {agents.map((agent) => (
            <li key={agent.id}>
              <button
                type="button"
                onClick={() => void actions.open(agent)}
                className="flex w-full min-w-0 cursor-pointer flex-col items-start gap-4 rounded-3xl bg-card p-5 text-left shadow-sm/5 outline-none transition-shadow hover:shadow-md/8 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <AgentAvatar avatar={agent.avatar} />
                <span className="flex w-full min-w-0 flex-col gap-0.5">
                  <span className="truncate font-semibold" dir="auto">
                    {agent.name}
                  </span>
                  <span className="truncate text-muted-foreground text-xs" dir="auto">
                    {agent.designation}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </WorkspacePageContainer>
    </div>
  );
}
