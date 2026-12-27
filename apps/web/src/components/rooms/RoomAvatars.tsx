import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";

import { cn } from "~/lib/utils";
import { AgentAvatar } from "../agents/AgentAvatar";

/** Two of the faces in a room, in the space one agent's face takes. */
export function RoomAvatars({
  agents,
  size = "md",
}: {
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly size?: "sm" | "md";
}) {
  const [first, second] = agents;
  return (
    <span aria-hidden className={cn("relative shrink-0", size === "md" ? "size-11" : "size-8")}>
      {first === undefined ? null : (
        <AgentAvatar
          avatar={first.avatar}
          size={size === "md" ? "sm" : "xs"}
          className="absolute top-0 left-0"
        />
      )}
      {second === undefined ? null : (
        <AgentAvatar
          avatar={second.avatar}
          size={size === "md" ? "sm" : "xs"}
          className="absolute right-0 bottom-0 ring-2 ring-background"
        />
      )}
    </span>
  );
}
