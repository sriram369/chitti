import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { ChittiRoom, ChittiRoomMessage, ChittiRoomPage } from "@t3tools/contracts/chittiRoom";

/** A quiet stretch this long gets a time stamp, as in any chat. */
const STAMP_GAP_MS = 60 * 60 * 1_000;

/** The agents in a room, in the room's order. */
export function roomAgents(
  room: ChittiRoom,
  agents: ReadonlyArray<ChittiAgent> | null,
): ReadonlyArray<ChittiAgent> {
  return room.members.flatMap(({ agentId }) => agents?.find((agent) => agent.id === agentId) ?? []);
}

/** Adds the newest page to what is shown, so messages that left the page stay on screen. */
export function withNewestPage(shown: ChittiRoomPage | null, page: ChittiRoomPage): ChittiRoomPage {
  const lastShown = shown?.messages.at(-1);
  const first = page.messages[0];
  // Without an overlap some messages in between are unknown, so what was shown is let go.
  if (!shown || !lastShown || !first || first.seq > lastShown.seq) return page;
  const added = page.messages.filter((message) => message.seq > lastShown.seq);
  return added.length === 0 ? shown : { ...shown, messages: [...shown.messages, ...added] };
}

export function withEarlierPage(shown: ChittiRoomPage, earlier: ChittiRoomPage): ChittiRoomPage {
  return {
    messages: [...earlier.messages, ...shown.messages],
    hasEarlier: earlier.hasEarlier,
  };
}

export interface RoomLine {
  readonly message: ChittiRoomMessage;
  readonly stamped: boolean;
  /** The first of several in a row from one agent, which carries its name and face. */
  readonly introduces: boolean;
}

export function roomLines(messages: ReadonlyArray<ChittiRoomMessage>): ReadonlyArray<RoomLine> {
  return messages.map((message, index) => {
    const before = messages[index - 1];
    const stamped =
      before === undefined ||
      message.createdAt - before.createdAt > STAMP_GAP_MS ||
      new Date(message.createdAt).toDateString() !== new Date(before.createdAt).toDateString();
    return {
      message,
      stamped,
      introduces: stamped || before.agentId !== message.agentId || before.kind !== message.kind,
    };
  });
}

/** The unfinished @name before the caret, or null when the person is not naming anyone. */
export function mentionBeforeCaret(
  text: string,
  caret: number,
): { readonly start: number; readonly query: string } | null {
  const match = /(?:^|[\s(])@([^\s@]*)$/u.exec(text.slice(0, caret));
  return match === null ? null : { start: caret - match[1]!.length - 1, query: match[1]! };
}
