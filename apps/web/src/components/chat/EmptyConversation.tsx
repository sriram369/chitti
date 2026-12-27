import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, Var } from "gt-react";
import { MessageSquareIcon } from "lucide-react";

import { useChittiAgentForThread } from "../../state/chittiAgents";
import { AgentAvatar } from "../agents/AgentAvatar";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";

/** Shown until the first message. An agent introduces itself by face, name and designation. */
export function EmptyConversation({ threadRef }: { readonly threadRef: ScopedThreadRef | null }) {
  const agent = useChittiAgentForThread(threadRef);
  if (agent !== null) {
    return (
      <Empty size="compact">
        <EmptyMedia>
          <AgentAvatar avatar={agent.avatar} size="lg" />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>
            <T>
              Say hello to <Var>{agent.name}</Var>
            </T>
          </EmptyTitle>
          <EmptyDescription>{agent.designation}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Empty size="compact">
      <EmptyMedia variant="icon">
        <MessageSquareIcon />
      </EmptyMedia>
      <EmptyHeader>
        <EmptyTitle>
          <T>No messages yet</T>
        </EmptyTitle>
        <EmptyDescription>
          <T>Send a message to start the conversation.</T>
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
