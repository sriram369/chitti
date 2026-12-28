import * as Schema from "effect/Schema";

import { ChittiAgentId, ChittiRoomId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const CHITTI_ROOM_NAME_MAX_LENGTH = 60;
export const CHITTI_ROOM_MEMBERS_MIN = 2;
export const CHITTI_ROOM_MEMBERS_MAX = 8;
export const CHITTI_ROOM_REPLY_LIMIT_MAX = 30;
export const CHITTI_ROOM_MESSAGE_MAX_LENGTH = 20_000;

/** Two replies from everyone, until the person picks another number. */
export const suggestedRoomReplyLimit = (members: number): number =>
  Math.min(CHITTI_ROOM_REPLY_LIMIT_MAX, Math.max(members, CHITTI_ROOM_MEMBERS_MIN) * 2);

export const ChittiRoomMessage = Schema.Struct({
  /** Grows with every message, so it orders them and names one. */
  seq: Schema.Int,
  /**
   * `failed`: an agent's turn ended without a reply, and the text says why.
   * `limit`: the agents used up their replies and wait for the person.
   */
  kind: Schema.Literals(["user", "agent", "failed", "limit"]),
  agentId: Schema.NullOr(ChittiAgentId),
  text: Schema.String,
  createdAt: Schema.Int,
});
export type ChittiRoomMessage = typeof ChittiRoomMessage.Type;

export const ChittiRoomMember = Schema.Struct({
  agentId: ChittiAgentId,
  /** The agent's own thread for this room, which shows its work. Null until its first turn. */
  threadId: Schema.NullOr(ThreadId),
});
export type ChittiRoomMember = typeof ChittiRoomMember.Type;

/** A meeting room as `chitti-core` keeps it. */
export const ChittiRoomRecord = Schema.Struct({
  id: ChittiRoomId,
  name: Schema.String,
  /** How many replies the agents may write before the person speaks again. */
  replyLimit: Schema.Int,
  members: Schema.Array(ChittiRoomMember),
  /** The start of the newest message. */
  lastMessage: Schema.NullOr(ChittiRoomMessage),
  unread: Schema.Int,
  createdAt: Schema.Int,
  archivedAt: Schema.NullOr(Schema.Int),
});
export type ChittiRoomRecord = typeof ChittiRoomRecord.Type;

export const ChittiRoom = Schema.Struct({
  ...ChittiRoomRecord.fields,
  /** The agent whose turn it is. */
  speaking: Schema.NullOr(ChittiAgentId),
  /** The agents who speak after it, in order. */
  waiting: Schema.Array(ChittiAgentId),
});
export type ChittiRoom = typeof ChittiRoom.Type;

export const ChittiRoomListInput = Schema.Struct({});
export const ChittiRoomListResult = Schema.Struct({ rooms: Schema.Array(ChittiRoom) });
export type ChittiRoomListResult = typeof ChittiRoomListResult.Type;

export const ChittiRoomCreateInput = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  agentIds: Schema.Array(ChittiAgentId),
  replyLimit: Schema.Int,
});
export type ChittiRoomCreateInput = typeof ChittiRoomCreateInput.Type;

export const ChittiRoomUpdateInput = Schema.Struct({
  id: ChittiRoomId,
  name: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(200))),
  agentIds: Schema.optional(Schema.Array(ChittiAgentId)),
  replyLimit: Schema.optional(Schema.Int),
});
export type ChittiRoomUpdateInput = typeof ChittiRoomUpdateInput.Type;

export const ChittiRoomTarget = Schema.Struct({ id: ChittiRoomId });
export type ChittiRoomTarget = typeof ChittiRoomTarget.Type;

/** Messages, oldest first. */
export const ChittiRoomPage = Schema.Struct({
  messages: Schema.Array(ChittiRoomMessage),
  hasEarlier: Schema.Boolean,
});
export type ChittiRoomPage = typeof ChittiRoomPage.Type;

export const ChittiRoomEarlierInput = Schema.Struct({ id: ChittiRoomId, before: Schema.Int });
export type ChittiRoomEarlierInput = typeof ChittiRoomEarlierInput.Type;

/** Naming agents with @ asks only them. Otherwise everyone in the room may answer. */
export const ChittiRoomSendInput = Schema.Struct({
  id: ChittiRoomId,
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(CHITTI_ROOM_MESSAGE_MAX_LENGTH)),
});
export type ChittiRoomSendInput = typeof ChittiRoomSendInput.Type;

export const ChittiRoomSeenInput = Schema.Struct({ id: ChittiRoomId, seq: Schema.Int });
export type ChittiRoomSeenInput = typeof ChittiRoomSeenInput.Type;

export class ChittiRoomError extends Schema.TaggedError<ChittiRoomError>()("ChittiRoomError", {
  reason: Schema.Literals(["invalid", "not_found", "conflict", "internal"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
