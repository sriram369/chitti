import { hasUnseenCompletion } from "@t3tools/client-runtime/state/thread-status";
import { T, useGT } from "gt-react";
import { type ReactNode, useState } from "react";

import { useAgentLastMessage } from "../agents/AgentRow";
import { markdownPlainText } from "../chat/timelineMinimapItems";
import { Button } from "../ui/button";
import type { DashboardChat } from "./dashboard.logic";
import { DashboardCard, DashboardTime } from "./DashboardCard";
import { type ChatIdentity, useChatIdentity } from "./useChatIdentity";

const SHOWN_AT_FIRST = 6;
/** One line is shown, so the rest of a long reply is not worth parsing. */
const PREVIEW_LENGTH = 400;

function ChatRow({
  chat,
  identity,
}: {
  readonly chat: DashboardChat;
  readonly identity: ChatIdentity;
}) {
  const { thread, room } = chat;
  const agentMessage = useAgentLastMessage(chat.environmentId, identity.agent, thread).data;
  const message = thread === null ? room.lastMessage : agentMessage?.message;
  const preview = markdownPlainText((message?.text ?? "").slice(0, PREVIEW_LENGTH));
  const unread = chat.thread === null ? chat.room.unread > 0 : hasUnseenCompletion(chat.thread);
  return (
    <li>
      <button
        type="button"
        onClick={identity.open}
        className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {identity.face}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate font-semibold text-sm" dir="auto">
              {identity.name}
            </span>
            <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs" dir="auto">
              {identity.caption}
            </span>
            <DashboardTime at={chat.at} />
          </span>
          <span className="flex min-w-0 items-center gap-2 text-muted-foreground text-xs empty:hidden">
            {preview === "" ? null : (
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {identity.speaker === null ? preview : `${identity.speaker}: ${preview}`}
              </span>
            )}
            {unread ? (
              <span className="ml-auto size-2 shrink-0 rounded-full bg-foreground">
                <span className="sr-only">
                  <T>New reply</T>
                </span>
              </span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

export function DashboardChats({
  title,
  chats,
}: {
  readonly title: ReactNode;
  readonly chats: ReadonlyArray<DashboardChat>;
}) {
  const gt = useGT();
  const identityOf = useChatIdentity();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? chats : chats.slice(0, SHOWN_AT_FIRST);
  return (
    <DashboardCard title={title}>
      <ul className="-mx-3 flex flex-col">
        {shown.map((chat) => (
          <ChatRow key={chat.key} chat={chat} identity={identityOf(chat)} />
        ))}
      </ul>
      {chats.length <= SHOWN_AT_FIRST ? null : (
        <Button
          size="sm"
          variant="ghost-muted"
          className="self-start"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? <T>Show fewer</T> : gt`Show all ${{ count: chats.length }}`}
        </Button>
      )}
    </DashboardCard>
  );
}
