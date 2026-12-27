import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { MessagesSquareIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { useChittiAgents } from "~/state/chittiAgents";
import { useProjects } from "~/state/entities";
import { AgentAvatar } from "../agents/AgentAvatar";
import { RoomAvatars } from "../rooms/RoomAvatars";
import { roomAgents } from "../rooms/room.logic";
import type { DashboardChat } from "./dashboard.logic";

export interface ChatIdentity {
  readonly face: ReactNode;
  readonly name: string;
  readonly caption: string | null;
  /** The agent whose own chat this is. */
  readonly agent: ChittiAgent | null;
  /** Who wrote the newest message of a room. */
  readonly speaker: string | null;
  readonly open: () => void;
}

/** Tells who a chat on the dashboard is with, and opens it. */
export function useChatIdentity(): (chat: DashboardChat) => ChatIdentity {
  const gt = useGT();
  const navigate = useNavigate();
  const agents = useChittiAgents();
  const projects = useProjects();

  return ({ thread, room }) => {
    if (thread === null) {
      return {
        face: <RoomAvatars agents={roomAgents(room, agents.all)} />,
        name: room.name,
        caption: gt`Meeting room`,
        agent: null,
        speaker: agents.all?.find(({ id }) => id === room.lastMessage?.agentId)?.name ?? null,
        open: () => void navigate({ to: "/rooms/$roomId", params: { roomId: room.id } }),
      };
    }
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    const agentId = room?.members.find(({ threadId }) => threadId === thread.id)?.agentId;
    const agent =
      thread.environmentId === agents.environmentId
        ? agents.all?.find(({ id, threadId }) => id === agentId || threadId === thread.id)
        : undefined;
    const openThread = () => void navigate({ to: "/$environmentId/$threadId", params: ref });
    if (agent === undefined) {
      const project = projects.find(
        ({ id, environmentId }) => id === thread.projectId && environmentId === ref.environmentId,
      );
      return {
        face: (
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
          >
            <MessagesSquareIcon className="size-5" />
          </span>
        ),
        name: thread.title,
        caption: project?.title ?? null,
        agent: null,
        speaker: null,
        open: openThread,
      };
    }
    return {
      face: <AgentAvatar avatar={agent.avatar} />,
      name: agent.name,
      caption: room?.name ?? agent.designation,
      agent: room === null ? agent : null,
      speaker: null,
      open: () => {
        // As from the agent list: the card of folders and scripts is rarely needed here.
        useRightPanelStore.getState().setThreadPanelOpen(ref, "inline", false);
        openThread();
      },
    };
  };
}
