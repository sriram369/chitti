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

import { useClientSettings } from "~/hooks/useSettings";
import { useThreadShell } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { markdownPlainText } from "../chat/timelineMinimapItems";
import { AgentAvatar } from "./AgentAvatar";
import { openEditAgent } from "./agentDialogStore";
import { ChatListRow } from "./ChatListRow";

type LastMessage = ChittiAgentLastMessageResult["message"];

/** The newest message of an agent's chat, read again whenever the chat moves on. */
export function useAgentLastMessage(
  environmentId: EnvironmentId,
  agent: ChittiAgent | null,
  shell: EnvironmentThreadShell | null,
) {
  const activity = `${shell?.latestRun?.runId}:${shell?.latestRun?.completedAt}:${shell?.latestUserMessageAt}`;
  return useEnvironmentQuery(
    shell === null || agent === null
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
  const lastMessageQuery = useAgentLastMessage(environmentId, agent, shell);
  const lastMessage = lastMessageQuery.data?.message ?? null;

  return (
    <ChatListRow
      face={<AgentAvatar avatar={agent.avatar} />}
      name={agent.name}
      caption={agent.designation}
      time={
        lastMessage === null
          ? null
          : formatDayAwareTimestamp(lastMessage.sentAt, timestampFormat, undefined, undefined, m)
      }
      preview={
        <AgentRowPreview shell={shell} loaded={lastMessageQuery.isSuccess} message={lastMessage} />
      }
      selected={selected}
      unread={unread}
      editLabel={gt`Edit agent`}
      onOpen={onOpen}
      onEdit={() => openEditAgent(agent.id)}
      onArchive={onArchive}
    />
  );
}
