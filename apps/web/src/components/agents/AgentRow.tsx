import type { ChittiAgent, ChittiAgentLastMessageResult } from "@t3tools/contracts/chittiAgent";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  hasUnseenCompletion,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { T, useGT, useMessages } from "gt-react";
import { EllipsisIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { contextMenuSourceOf } from "~/contextMenuSource";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { useThreadShell } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { markdownPlainText } from "../chat/timelineMinimapItems";
import { Button } from "../ui/button";
import { AgentAvatar } from "./AgentAvatar";
import { openEditAgent } from "./agentDialogStore";

type LastMessage = ChittiAgentLastMessageResult["message"];

function useLastMessage(
  environmentId: EnvironmentId,
  agent: ChittiAgent,
  shell: EnvironmentThreadShell | null,
) {
  const activity = `${shell?.latestRun?.runId}:${shell?.latestRun?.completedAt}:${shell?.latestUserMessageAt}`;
  return useEnvironmentQuery(
    shell === null
      ? null
      : serverEnvironment.chittiAgentLastMessage({
          environmentId,
          input: { id: agent.id, activity },
        }),
  );
}

function AgentRowPreview({
  shell,
  loaded,
  message,
}: {
  readonly shell: EnvironmentThreadShell | null;
  readonly loaded: boolean;
  readonly message: LastMessage;
}) {
  if (shell !== null && resolveThreadRequest(shell) !== null) {
    return (
      <span className="font-medium text-warning-foreground">
        <T>Needs you</T>
      </span>
    );
  }
  if (threadRuntimeIsActive(shell?.runtime)) return <T>Working…</T>;
  if (message === null) return loaded ? <T>Say hello</T> : null;
  const text = markdownPlainText(message.text);
  if (text === "") return <T>Sent a file</T>;
  return message.fromUser ? (
    <>
      <T>You:</T> {text}
    </>
  ) : (
    text
  );
}

export function AgentRow({
  environmentId,
  agent,
  selected,
  onOpen,
  onArchive,
}: {
  readonly environmentId: EnvironmentId;
  readonly agent: ChittiAgent;
  readonly selected: boolean;
  readonly onOpen: () => void;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const shell = useThreadShell(
    agent.threadId === null ? null : scopeThreadRef(environmentId, agent.threadId),
  );
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const unread = !selected && shell !== null && hasUnseenCompletion(shell);
  const lastMessageQuery = useLastMessage(environmentId, agent, shell);
  const lastMessage = lastMessageQuery.data?.message ?? null;

  const showMenu = async (position: { x: number; y: number }, event: MouseEvent) => {
    const action = await readLocalApi()?.contextMenu.show(
      [
        { id: "edit", label: gt`Edit agent`, icon: "pencil" },
        { id: "archive", label: gt`Archive`, icon: "archive", separatorBefore: true },
      ],
      position,
      contextMenuSourceOf(event),
    );
    if (action === "edit") openEditAgent(agent.id);
    if (action === "archive") onArchive();
  };

  return (
    <li
      className="group/agent relative"
      onContextMenu={(event) => {
        event.preventDefault();
        void showMenu({ x: event.clientX, y: event.clientY }, event);
      }}
    >
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        onClick={onOpen}
        className={cn(
          "flex h-15.5 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected ? "bg-sidebar-row-active shadow-xs" : "hover:bg-sidebar-row-hover",
        )}
      >
        <AgentAvatar avatar={agent.avatar} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="max-w-3/5 shrink-0 truncate font-semibold text-sm" dir="auto">
              {agent.name}
            </span>
            <span
              className="min-w-0 truncate rounded-md bg-sidebar-control-surface px-1.5 text-2xs text-sidebar-muted-foreground leading-4"
              dir="auto"
            >
              {agent.designation}
            </span>
            {lastMessage === null ? null : (
              <span className="ml-auto shrink-0 text-2xs text-sidebar-muted-foreground tabular-nums group-focus-within/agent:invisible group-hover/agent:invisible">
                {formatDayAwareTimestamp(
                  lastMessage.sentAt,
                  timestampFormat,
                  undefined,
                  undefined,
                  m,
                )}
              </span>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-2 text-sidebar-muted-foreground text-xs">
            <span className="min-w-0 flex-1 truncate" dir="auto">
              <AgentRowPreview
                shell={shell}
                loaded={lastMessageQuery.isSuccess}
                message={lastMessage}
              />
            </span>
            {unread ? (
              <span className="size-2 shrink-0 rounded-full bg-foreground">
                <span className="sr-only">
                  <T>New reply</T>
                </span>
              </span>
            ) : null}
          </span>
        </span>
      </button>
      <div className="absolute top-1.5 right-1.5 opacity-0 focus-within:opacity-100 group-hover/agent:opacity-100 pointer-coarse:hidden">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Actions for ${{ name: agent.name }}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            void showMenu({ x: box.left, y: box.bottom + 4 }, event);
          }}
        >
          <EllipsisIcon />
        </Button>
      </div>
    </li>
  );
}

export function AgentRowList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="flex flex-col gap-0.5">
      {children}
    </ul>
  );
}
