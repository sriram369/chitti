import { T, useGT } from "gt-react";
import { ArchiveRestoreIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { useChittiAgents } from "~/state/chittiAgents";
import { SidebarChromeHeader, SidebarUpdatesFooter } from "../sidebar/SidebarChrome";
import { SidebarHeaderIconButton } from "../sidebar/SidebarThreadHeader";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { SidebarContent, SidebarGroup, useSidebarMobile } from "../ui/sidebar";
import { AgentAvatar } from "./AgentAvatar";
import { openCreateAgent } from "./agentDialogStore";
import { AgentRow, AgentRowList } from "./AgentRow";
import { useAgentActions } from "./useAgentActions";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

export function AgentSidebar() {
  const { environmentId } = useChittiAgents();
  return (
    <>
      <SidebarChromeHeader isElectron={isElectron} />
      {environmentId === null ? null : <AgentSidebarList environmentId={environmentId} />}
      <SidebarUpdatesFooter />
    </>
  );
}

function AgentSidebarList({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const { all, active, archived, error, refresh } = useChittiAgents();
  const actions = useAgentActions(environmentId);
  const openThreadId = useThreadRouteRef()?.threadId ?? null;
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [query, setQuery] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const wanted = query.trim().toLowerCase();
  const matches = ({ name, designation }: { name: string; designation: string }) =>
    `${name} ${designation}`.toLowerCase().includes(wanted);
  const shown = active.filter(matches);
  const shownArchived = archived.filter(matches);
  const closeOnPhone = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarContent
      fixedHeader={
        <SidebarGroup>
          <div className="flex items-center gap-1">
            <InputGroup className="min-w-0 flex-1">
              <InputGroupInput
                nativeInput
                size="sm"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder={gt({ context: "search field placeholder" })`Search`}
                aria-label={gt`Search agents`}
              />
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
            </InputGroup>
            <SidebarHeaderIconButton
              label={gt`New agent`}
              onClick={() => {
                closeOnPhone();
                openCreateAgent();
              }}
            >
              <PlusIcon />
            </SidebarHeaderIconButton>
          </div>
        </SidebarGroup>
      }
    >
      <SidebarGroup>
        {error !== null ? (
          <div className="flex flex-col items-start gap-2 p-2 text-sidebar-muted-foreground text-xs">
            <p>{error}</p>
            <Button size="xs" variant="outline" onClick={refresh}>
              <T>Try again</T>
            </Button>
          </div>
        ) : all === null ? null : shown.length > 0 ? (
          <AgentRowList label={gt`Agents`}>
            {shown.map((agent) => (
              <AgentRow
                key={agent.id}
                environmentId={environmentId}
                agent={agent}
                selected={agent.threadId !== null && agent.threadId === openThreadId}
                onOpen={() => {
                  closeOnPhone();
                  void actions.open(agent);
                }}
                onArchive={() =>
                  void actions.archive(agent, { leavePage: agent.threadId === openThreadId })
                }
              />
            ))}
          </AgentRowList>
        ) : (
          <p className="p-2 text-sidebar-muted-foreground text-xs">
            {wanted ? <T>No agent matches your search.</T> : <T>Your agents will show here.</T>}
          </p>
        )}
      </SidebarGroup>
      {shownArchived.length > 0 ? (
        <SidebarGroup>
          <CollapsibleSectionHeader
            expanded={archivedOpen}
            onClick={() => setArchivedOpen((open) => !open)}
          >
            <T>Archived</T>
          </CollapsibleSectionHeader>
          {archivedOpen ? (
            <AgentRowList label={gt`Archived agents`}>
              {shownArchived.map((agent) => (
                <li key={agent.id} className="flex h-11 items-center gap-3 px-2">
                  <AgentAvatar avatar={agent.avatar} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm" dir="auto">
                    {agent.name}
                  </span>
                  <SidebarHeaderIconButton
                    label={gt`Restore ${{ name: agent.name }}`}
                    onClick={() => {
                      closeOnPhone();
                      void actions.restore(agent);
                    }}
                  >
                    <ArchiveRestoreIcon />
                  </SidebarHeaderIconButton>
                </li>
              ))}
            </AgentRowList>
          ) : null}
        </SidebarGroup>
      ) : null}
    </SidebarContent>
  );
}
