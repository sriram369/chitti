import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useParams } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { ArchiveRestoreIcon, BotIcon, PlusIcon, SearchIcon, UsersIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { isElectron } from "~/env";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { useChittiAgents } from "~/state/chittiAgents";
import { useChittiRooms } from "~/state/chittiRooms";
import { RoomAvatars } from "../rooms/RoomAvatars";
import { openCreateRoom } from "../rooms/roomDialogStore";
import { RoomRow } from "../rooms/RoomRow";
import { roomAgents } from "../rooms/room.logic";
import { useRoomActions } from "../rooms/useRoomActions";
import { SidebarChromeHeader, SidebarUpdatesFooter } from "../sidebar/SidebarChrome";
import { SidebarHeaderIconButton } from "../sidebar/SidebarThreadHeader";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarContent, SidebarGroup, useSidebarMobile } from "../ui/sidebar";
import { AgentAvatar } from "./AgentAvatar";
import { openCreateAgent } from "./agentDialogStore";
import { AgentRow } from "./AgentRow";
import { ChatList } from "./ChatListRow";
import { useAgentActions } from "./useAgentActions";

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

function ListProblem({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-2 p-2 text-sidebar-muted-foreground text-xs">
      <p>{message}</p>
      <Button size="xs" variant="outline" onClick={onRetry}>
        <T>Try again</T>
      </Button>
    </div>
  );
}

function ArchivedRow({
  face,
  name,
  onRestore,
}: {
  readonly face: ReactNode;
  readonly name: string;
  readonly onRestore: () => void;
}) {
  const gt = useGT();
  return (
    <li className="flex h-11 items-center gap-3 px-2">
      {face}
      <span className="min-w-0 flex-1 truncate text-sm" dir="auto">
        {name}
      </span>
      <SidebarHeaderIconButton label={gt`Restore ${{ name }}`} onClick={onRestore}>
        <ArchiveRestoreIcon />
      </SidebarHeaderIconButton>
    </li>
  );
}

function AgentSidebarList({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const agents = useChittiAgents();
  const rooms = useChittiRooms();
  const agentActions = useAgentActions(environmentId);
  const roomActions = useRoomActions(environmentId);
  const openThreadId = useThreadRouteRef()?.threadId ?? null;
  const openRoomId = useParams({ strict: false, select: (params) => params.roomId });
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [query, setQuery] = useState("");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const wanted = query.trim().toLowerCase();
  const matches = (...words: ReadonlyArray<string>) =>
    words.join(" ").toLowerCase().includes(wanted);
  const shownAgents = agents.active.filter((agent) => matches(agent.name, agent.designation));
  const shownRooms = rooms.active.filter((room) => matches(room.name));
  const archivedAgents = agents.archived.filter((agent) => matches(agent.name, agent.designation));
  const archivedRooms = rooms.archived.filter((room) => matches(room.name));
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
                aria-label={gt`Search agents and meeting rooms`}
              />
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
            </InputGroup>
            <Menu>
              <MenuTrigger
                render={<SidebarHeaderIconButton label={gt`New agent or meeting room`} />}
              >
                <PlusIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem
                  onClick={() => {
                    closeOnPhone();
                    openCreateAgent();
                  }}
                >
                  <BotIcon />
                  <T>New agent</T>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    closeOnPhone();
                    openCreateRoom();
                  }}
                >
                  <UsersIcon />
                  <T>New meeting room</T>
                </MenuItem>
              </MenuPopup>
            </Menu>
          </div>
        </SidebarGroup>
      }
    >
      {rooms.error !== null && agents.error === null ? (
        <SidebarGroup>
          <ListProblem message={rooms.error} onRetry={rooms.refresh} />
        </SidebarGroup>
      ) : shownRooms.length > 0 ? (
        <SidebarGroup>
          <CollapsibleSectionHeader>
            <T>Meeting rooms</T>
          </CollapsibleSectionHeader>
          <ChatList label={gt`Meeting rooms`}>
            {shownRooms.map((room) => {
              const selected =
                room.id === openRoomId ||
                room.members.some(({ threadId }) => threadId !== null && threadId === openThreadId);
              return (
                <RoomRow
                  key={room.id}
                  environmentId={environmentId}
                  room={room}
                  agents={roomAgents(room, agents.all)}
                  selected={selected}
                  onOpen={() => {
                    closeOnPhone();
                    roomActions.open(room);
                  }}
                  onArchive={() => void roomActions.archive(room, { leavePage: selected })}
                />
              );
            })}
          </ChatList>
        </SidebarGroup>
      ) : null}
      <SidebarGroup>
        {shownRooms.length > 0 ? (
          <CollapsibleSectionHeader>
            <T>Agents</T>
          </CollapsibleSectionHeader>
        ) : null}
        {agents.error !== null ? (
          <ListProblem message={agents.error} onRetry={agents.refresh} />
        ) : agents.all === null ? null : shownAgents.length > 0 ? (
          <ChatList label={gt`Agents`}>
            {shownAgents.map((agent) => (
              <AgentRow
                key={agent.id}
                environmentId={environmentId}
                agent={agent}
                selected={agent.threadId !== null && agent.threadId === openThreadId}
                onOpen={() => {
                  closeOnPhone();
                  void agentActions.open(agent);
                }}
                onArchive={() =>
                  void agentActions.archive(agent, { leavePage: agent.threadId === openThreadId })
                }
              />
            ))}
          </ChatList>
        ) : (
          <p className="p-2 text-sidebar-muted-foreground text-xs">
            {wanted ? <T>No agent matches your search.</T> : <T>Your agents will show here.</T>}
          </p>
        )}
      </SidebarGroup>
      {archivedAgents.length + archivedRooms.length > 0 ? (
        <SidebarGroup>
          <CollapsibleSectionHeader
            expanded={archivedOpen}
            onClick={() => setArchivedOpen((open) => !open)}
          >
            <T>Archived</T>
          </CollapsibleSectionHeader>
          {archivedOpen ? (
            <ChatList label={gt`Archived`}>
              {archivedRooms.map((room) => (
                <ArchivedRow
                  key={room.id}
                  face={<RoomAvatars agents={roomAgents(room, agents.all)} size="sm" />}
                  name={room.name}
                  onRestore={() => {
                    closeOnPhone();
                    void roomActions.restore(room);
                  }}
                />
              ))}
              {archivedAgents.map((agent) => (
                <ArchivedRow
                  key={agent.id}
                  face={<AgentAvatar avatar={agent.avatar} size="sm" />}
                  name={agent.name}
                  onRestore={() => {
                    closeOnPhone();
                    void agentActions.restore(agent);
                  }}
                />
              ))}
            </ChatList>
          ) : null}
        </SidebarGroup>
      ) : null}
    </SidebarContent>
  );
}
