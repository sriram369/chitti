import type { ChittiRoomId, EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { ChittiRoom, ChittiRoomPage } from "@t3tools/contracts/chittiRoom";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";

import { isElectron } from "~/env";
import { useClientSettings } from "~/hooks/useSettings";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useChittiAgents } from "~/state/chittiAgents";
import { useChittiRoomMessages, useChittiRooms } from "~/state/chittiRooms";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { AgentAvatar } from "../agents/AgentAvatar";
import ChatMarkdown from "../ChatMarkdown";
import { Button, InlineButton } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarInset } from "../ui/sidebar";
import { Spinner } from "../ui/spinner";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import {
  roomAgents,
  type RoomLine,
  roomLines,
  withEarlierPage,
  withNewestPage,
} from "./room.logic";
import { RoomComposer } from "./RoomComposer";
import { openEditRoom } from "./roomDialogStore";
import { RoomAvatars } from "./RoomAvatars";
import { useRoomSpeaker } from "./RoomRow";
import { useRoomActions } from "./useRoomActions";

export function RoomPage({ roomId }: { readonly roomId: ChittiRoomId }) {
  const gt = useGT();
  const { environmentId, all, error, refresh } = useChittiRooms();
  const agents = useChittiAgents();
  const room = all?.find((candidate) => candidate.id === roomId) ?? null;
  return (
    <SidebarInset
      {...workspaceAreaProps("room", 1, gt`Meeting room`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      {room !== null && environmentId !== null && agents.all !== null ? (
        <OpenRoom
          environmentId={environmentId}
          room={room}
          agents={roomAgents(room, agents.all)}
          everyAgent={agents.all}
        />
      ) : (
        <>
          <WorkspacePageHeader electron={isElectron} />
          {error !== null ? (
            <Empty className="flex-1">
              <EmptyHeader>
                <EmptyTitle>
                  <T>The meeting room could not be loaded</T>
                </EmptyTitle>
                <EmptyDescription>{error}</EmptyDescription>
                <Button className="mt-5" onClick={refresh}>
                  <T>Try again</T>
                </Button>
              </EmptyHeader>
            </Empty>
          ) : all === null || agents.all === null ? null : (
            <Empty className="flex-1">
              <EmptyHeader>
                <EmptyTitle>
                  <T>This meeting room no longer exists</T>
                </EmptyTitle>
                <Button className="mt-5" render={<Link to="/agents" />}>
                  <T>Go to agents</T>
                </Button>
              </EmptyHeader>
            </Empty>
          )}
        </>
      )}
    </SidebarInset>
  );
}

function OpenRoom({
  environmentId,
  room,
  agents,
  everyAgent,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  readonly agents: ReadonlyArray<ChittiAgent>;
  /** Past members still need their name and face beside what they said. */
  readonly everyAgent: ReadonlyArray<ChittiAgent>;
}) {
  const gt = useGT();
  const actions = useRoomActions(environmentId);
  const query = useChittiRoomMessages(environmentId, room.id);
  const [newest, setNewest] = useState<ChittiRoomPage | null>(null);
  const [shown, setShown] = useState<ChittiRoomPage | null>(null);
  const page = query.data ?? null;
  if (page !== null && page !== newest) {
    setNewest(page);
    setShown(withNewestPage(shown, page));
  }
  useMarkSeen(environmentId, room, shown?.messages.at(-1)?.seq ?? null);

  return (
    <>
      <WorkspacePageHeader electron={isElectron}>
        <SharedTooltipTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              className="-ml-2 min-w-0 shrink [-webkit-app-region:no-drag]"
              aria-label={gt`Edit ${{ name: room.name }}`}
              onClick={() => openEditRoom(room.id)}
            />
          }
          label={gt`Edit meeting room`}
          side="bottom"
        >
          <span aria-hidden className="flex shrink-0 -space-x-1.5">
            {agents.map((agent) => (
              <AgentAvatar
                key={agent.id}
                avatar={agent.avatar}
                size="xs"
                className="ring-2 ring-background"
              />
            ))}
          </span>
          <span className="min-w-0 truncate" dir="auto">
            {room.name}
          </span>
          <span className="hidden min-w-0 truncate font-normal text-muted-foreground text-xs sm:block">
            {agents.map((agent) => agent.name).join(", ")}
          </span>
        </SharedTooltipTrigger>
      </WorkspacePageHeader>
      {query.error !== null && shown === null ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>
              <T>The messages could not be loaded</T>
            </EmptyTitle>
            <EmptyDescription>{query.error}</EmptyDescription>
            <Button className="mt-5" onClick={query.refresh}>
              <T>Try again</T>
            </Button>
          </EmptyHeader>
        </Empty>
      ) : shown === null ? (
        <div className="flex-1" />
      ) : shown.messages.length === 0 ? (
        <Empty size="compact" className="flex-1">
          <EmptyMedia>
            <RoomAvatars agents={agents} />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>
              <T>Start the meeting</T>
            </EmptyTitle>
            <EmptyDescription>
              <T>Everyone answers in turn. Write @ and a name to ask one agent.</T>
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <RoomTimeline
          environmentId={environmentId}
          room={room}
          agents={everyAgent}
          shown={shown}
          onShow={setShown}
          onGoOn={() => void actions.goOn(room)}
        />
      )}
      {room.archivedAt === null ? (
        <RoomComposer
          environmentId={environmentId}
          room={room}
          agents={agents}
          onStop={() => void actions.stop(room)}
        />
      ) : (
        <div className="flex items-center justify-center gap-3 px-4 pt-2 pb-5 text-muted-foreground text-sm">
          <T>This meeting room is archived.</T>
          <Button size="sm" variant="outline" onClick={() => void actions.restore(room)}>
            <T>Restore</T>
          </Button>
        </div>
      )}
    </>
  );
}

/** Marks the newest message read while the person has this window in front of them. */
function useMarkSeen(environmentId: EnvironmentId, room: ChittiRoom, newest: number | null) {
  const markSeen = useAtomCommand(serverEnvironment.markChittiRoomSeen, { reportFailure: false });
  const mark = useEffectEvent(
    (seq: number) => void markSeen({ environmentId, input: { id: room.id, seq } }),
  );
  const { unread } = room;
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- reading a message is told to the server, once per new message and again when the window comes back to the front
  useEffect(() => {
    if (newest === null || unread === 0) return;
    const markIfLooking = () => {
      if (document.hasFocus()) mark(newest);
    };
    markIfLooking();
    window.addEventListener("focus", markIfLooking);
    return () => window.removeEventListener("focus", markIfLooking);
  }, [newest, unread]);
}

function RoomTimeline({
  environmentId,
  room,
  agents,
  shown,
  onShow,
  onGoOn,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly shown: ChittiRoomPage;
  readonly onShow: (page: ChittiRoomPage) => void;
  readonly onGoOn: () => void;
}) {
  const gt = useGT();
  const last = shown.messages.at(-1);
  const busy = room.speaking !== null || room.waiting.length > 0;
  return (
    // The reversed column keeps the newest message in view, and what the person reads in place.
    <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-y-contain scrollbar-gutter-both">
      <div
        role="log"
        aria-label={gt`Messages in ${{ name: room.name }}`}
        className="mx-auto mb-auto flex w-full max-w-[calc(var(--chat-content-max-width)+1.5rem)] flex-col gap-3 px-3 pt-4 pb-6"
      >
        {shown.hasEarlier ? (
          <EarlierMessages
            environmentId={environmentId}
            room={room}
            shown={shown}
            onShow={onShow}
          />
        ) : null}
        {roomLines(shown.messages).map((line) => (
          <RoomMessage
            key={line.message.seq}
            environmentId={environmentId}
            line={line}
            agent={agents.find((agent) => agent.id === line.message.agentId) ?? null}
            threadId={
              room.members.find((member) => member.agentId === line.message.agentId)?.threadId ??
              null
            }
          />
        ))}
        {busy ? (
          <RoomActivity environmentId={environmentId} room={room} agents={agents} />
        ) : last?.kind === "limit" ? (
          <GoOn onGoOn={onGoOn} label={<T>Let them go on</T>}>
            <T>The agents paused and wait for you.</T>
          </GoOn>
        ) : last?.kind === "user" ? (
          <GoOn onGoOn={onGoOn} label={<T>Ask again</T>}>
            <T>Nobody answered.</T>
          </GoOn>
        ) : null}
      </div>
    </div>
  );
}

function EarlierMessages({
  environmentId,
  room,
  shown,
  onShow,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  readonly shown: ChittiRoomPage;
  readonly onShow: (page: ChittiRoomPage) => void;
}) {
  const readEarlier = useAtomCommand(serverEnvironment.readEarlierChittiRoomMessages);
  const [loading, setLoading] = useState(false);
  const show = useEffectEvent((earlier: ChittiRoomPage) => onShow(withEarlierPage(shown, earlier)));
  const load = async () => {
    const first = shown.messages[0];
    if (loading || first === undefined) return;
    setLoading(true);
    const result = await readEarlier({ environmentId, input: { id: room.id, before: first.seq } });
    setLoading(false);
    if (result._tag === "Success") show(result.value);
  };
  return (
    <Button
      size="sm"
      variant="ghost-muted"
      className="self-center"
      disabled={loading}
      onClick={() => void load()}
    >
      {loading ? <Spinner /> : null}
      <T>Show earlier messages</T>
    </Button>
  );
}

function RoomMessage({
  environmentId,
  line: { message, stamped, introduces },
  agent,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly line: RoomLine;
  readonly agent: ChittiAgent | null;
  readonly threadId: ThreadId | null;
}) {
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const stamp = stamped ? (
    <p className="py-2 text-center text-muted-foreground text-xs">
      {formatDayAwareTimestamp(
        new Date(message.createdAt).toISOString(),
        timestampFormat,
        undefined,
        undefined,
        m,
      )}
    </p>
  ) : null;

  if (message.kind === "limit") return stamp;
  if (message.kind === "user") {
    return (
      <>
        {stamp}
        <div className="flex justify-end">
          <div className="min-w-0 max-w-[80%] rounded-2xl bg-message px-4 py-2.5 text-message-foreground">
            <ChatMarkdown
              text={message.text}
              cwd={undefined}
              environmentId={environmentId}
              lineBreaks
              className="user-message-markdown text-message-foreground"
            />
          </div>
        </div>
      </>
    );
  }
  const threadRef = threadId === null ? null : scopeThreadRef(environmentId, threadId);
  return (
    <>
      {stamp}
      <div className="group/message flex min-w-0 items-start gap-2 sm:pe-10">
        {introduces ? (
          <AgentAvatar avatar={agent?.avatar ?? ""} size="sm" className="mt-1" />
        ) : (
          <span aria-hidden className="w-8 shrink-0" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {introduces ? (
            <p className="flex min-w-0 items-baseline gap-1.5 px-1 text-xs">
              <span className="truncate font-semibold" dir="auto">
                {agent?.name ?? <T>Former member</T>}
              </span>
              <span className="min-w-0 truncate text-muted-foreground" dir="auto">
                {agent?.designation}
              </span>
              {threadRef === null ? null : (
                <InlineButton
                  tone="muted"
                  className="ms-1 opacity-0 focus-visible:opacity-100 group-hover/message:opacity-100 pointer-coarse:opacity-100"
                  render={<Link to="/$environmentId/$threadId" params={threadRef} />}
                >
                  <T>Show work</T>
                </InlineButton>
              )}
            </p>
          ) : null}
          <div className="flex min-w-0">
            {message.kind === "failed" ? (
              <div className="w-fit min-w-0 max-w-full rounded-2xl rounded-ss-md border border-destructive/30 px-4 py-2.5 text-sm">
                <p className="font-medium">
                  <T>Could not answer</T>
                </p>
                <p className="wrap-anywhere text-muted-foreground" dir="auto">
                  {message.text}
                </p>
              </div>
            ) : (
              <div className="w-fit min-w-0 max-w-full rounded-2xl rounded-ss-md bg-card px-4 py-2.5 text-card-foreground shadow-xs/5">
                <ChatMarkdown
                  text={message.text}
                  cwd={agent?.folder}
                  environmentId={environmentId}
                  threadRef={threadRef ?? undefined}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function RoomActivity({
  environmentId,
  room,
  agents,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  readonly agents: ReadonlyArray<ChittiAgent>;
}) {
  const speaker = useRoomSpeaker(environmentId, room, agents);
  if (speaker === null) return null;
  const { agent, threadId, needsYou } = speaker;
  const next = room.waiting.flatMap((id) => agents.find((other) => other.id === id)?.name ?? []);
  return (
    <div role="status" className="flex min-w-0 items-center gap-2">
      <AgentAvatar avatar={agent.avatar} size="sm" />
      <p className="min-w-0 truncate px-1 text-muted-foreground text-sm">
        {needsYou ? (
          <T>
            <Var>{agent.name}</Var> needs you
          </T>
        ) : (
          <T>
            <Var>{agent.name}</Var> is working…
          </T>
        )}
        {next.length === 0 ? null : (
          <span className="ms-2 text-xs">
            <T>
              Next: <Var>{next.join(", ")}</Var>
            </T>
          </span>
        )}
      </p>
      {threadId === null ? null : (
        <Button
          size="xs"
          variant={needsYou ? "accent" : "ghost-muted"}
          render={
            <Link to="/$environmentId/$threadId" params={scopeThreadRef(environmentId, threadId)} />
          }
        >
          {needsYou ? <T>Answer</T> : <T>Show work</T>}
        </Button>
      )}
    </div>
  );
}

function GoOn({
  children,
  label,
  onGoOn,
}: {
  readonly children: ReactNode;
  readonly label: ReactNode;
  readonly onGoOn: () => void;
}) {
  return (
    <div className="flex items-center justify-center gap-3 py-2 text-muted-foreground text-sm">
      <span>{children}</span>
      <Button size="sm" variant="outline" onClick={onGoOn}>
        {label}
      </Button>
    </div>
  );
}
