import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { ChittiRoom } from "@t3tools/contracts/chittiRoom";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import { T, useGT, useMessages, Var } from "gt-react";
import { UsersIcon } from "lucide-react";

import { useClientSettings } from "~/hooks/useSettings";
import { useThreadShell } from "~/state/entities";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { ChatListRow } from "../agents/ChatListRow";
import { markdownPlainText } from "../chat/timelineMinimapItems";
import { RoomAvatars } from "./RoomAvatars";
import { openEditRoom } from "./roomDialogStore";

/** The agent whose turn it is, and whether it waits for the person's answer or approval. */
export function useRoomSpeaker(
  environmentId: EnvironmentId,
  room: ChittiRoom,
  agents: ReadonlyArray<ChittiAgent>,
) {
  const threadId =
    room.members.find((member) => member.agentId === room.speaking)?.threadId ?? null;
  const shell = useThreadShell(threadId === null ? null : scopeThreadRef(environmentId, threadId));
  const agent = agents.find((candidate) => candidate.id === room.speaking);
  if (agent === undefined) return null;
  return { agent, threadId, needsYou: shell !== null && resolveThreadRequest(shell) !== null };
}

function RoomRowPreview({
  room,
  agents,
  speaker,
}: {
  readonly room: ChittiRoom;
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly speaker: ReturnType<typeof useRoomSpeaker>;
}) {
  if (speaker?.needsYou) {
    return (
      <span className="font-medium text-warning-foreground">
        <T>Needs you</T>
      </span>
    );
  }
  if (speaker !== null) {
    return (
      <T>
        <Var>{speaker.agent.name}</Var> is working…
      </T>
    );
  }
  const message = room.lastMessage;
  if (message === null) return <T>Say hello</T>;
  if (message.kind === "limit") return <T>Waiting for you to go on</T>;
  const text = markdownPlainText(message.text);
  if (message.kind === "user") {
    return (
      <>
        <T>You:</T> {text}
      </>
    );
  }
  const name = agents.find((agent) => agent.id === message.agentId)?.name;
  return name === undefined ? text : `${name}: ${text}`;
}

export function RoomRow({
  environmentId,
  room,
  agents,
  selected,
  onOpen,
  onArchive,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  /** The room's agents, in its order. */
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly selected: boolean;
  readonly onOpen: () => void;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const speaker = useRoomSpeaker(environmentId, room, agents);
  return (
    <ChatListRow
      face={<RoomAvatars agents={agents} />}
      name={room.name}
      caption={
        <span className="flex items-center gap-1 tabular-nums">
          <UsersIcon aria-hidden className="size-2.5" />
          {room.members.length}
          <span className="sr-only">
            <T>agents</T>
          </span>
        </span>
      }
      time={
        room.lastMessage === null
          ? null
          : formatDayAwareTimestamp(
              new Date(room.lastMessage.createdAt).toISOString(),
              timestampFormat,
              undefined,
              undefined,
              m,
            )
      }
      preview={<RoomRowPreview room={room} agents={agents} speaker={speaker} />}
      selected={selected}
      unread={!selected && room.unread > 0}
      editLabel={gt`Edit meeting room`}
      onOpen={onOpen}
      onEdit={() => openEditRoom(room.id)}
      onArchive={onArchive}
    />
  );
}
