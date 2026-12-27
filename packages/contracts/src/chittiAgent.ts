import * as Schema from "effect/Schema";

import { ChittiAgentId, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";

export const CHITTI_AGENT_NAME_MAX_LENGTH = 40;
export const CHITTI_AGENT_DESIGNATION_MAX_LENGTH = 60;
export const CHITTI_AGENT_BRIEF_MAX_LENGTH = 4_000;
/** Codex reads no more than this of a project's instructions, so neither provider gets more. */
export const CHITTI_AGENT_INSTRUCTIONS_MAX_BYTES = 32 * 1024;

export const ChittiAgent = Schema.Struct({
  id: ChittiAgentId,
  name: Schema.String,
  designation: Schema.String,
  /** A token clients draw. One they do not know falls back to a default face. */
  avatar: Schema.String,
  /** The agent's own folder. Its instructions live there and it works there. */
  folder: Schema.String,
  projectId: Schema.NullOr(ProjectId),
  threadId: Schema.NullOr(ThreadId),
  createdAt: Schema.Int,
  updatedAt: Schema.Int,
  archivedAt: Schema.NullOr(Schema.Int),
});
export type ChittiAgent = typeof ChittiAgent.Type;

export const ChittiAgentListInput = Schema.Struct({});
export const ChittiAgentListResult = Schema.Struct({ agents: Schema.Array(ChittiAgent) });
export type ChittiAgentListResult = typeof ChittiAgentListResult.Type;

export const ChittiAgentCreateInput = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  designation: TrimmedNonEmptyString.check(Schema.isMaxLength(200)),
  avatar: TrimmedNonEmptyString.check(Schema.isMaxLength(40)),
  brief: Schema.optional(Schema.String.check(Schema.isMaxLength(20_000))),
  modelSelection: ModelSelection,
  /** The agent opens its new chat with a short hello, instead of waiting for the first message. */
  sayHello: Schema.optional(Schema.Boolean),
});
export type ChittiAgentCreateInput = typeof ChittiAgentCreateInput.Type;

export const ChittiAgentUpdateInput = Schema.Struct({
  id: ChittiAgentId,
  name: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(200))),
  designation: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(200))),
  avatar: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(40))),
});
export type ChittiAgentUpdateInput = typeof ChittiAgentUpdateInput.Type;

export const ChittiAgentTarget = Schema.Struct({ id: ChittiAgentId });
export type ChittiAgentTarget = typeof ChittiAgentTarget.Type;

export const ChittiAgentLastMessageInput = Schema.Struct({
  id: ChittiAgentId,
  /** Changes when the chat moves on, so a client that caches by input asks again. */
  activity: Schema.String.check(Schema.isMaxLength(200)),
});
export type ChittiAgentLastMessageInput = typeof ChittiAgentLastMessageInput.Type;

/** The start of the newest finished message in the agent's chat, or null in an empty one. */
export const ChittiAgentLastMessageResult = Schema.Struct({
  message: Schema.NullOr(
    Schema.Struct({
      fromUser: Schema.Boolean,
      text: Schema.String,
      sentAt: Schema.String,
    }),
  ),
});
export type ChittiAgentLastMessageResult = typeof ChittiAgentLastMessageResult.Type;

/** Gives the agent a chat when it has none, for example after the old one was deleted. */
export const ChittiAgentOpenInput = Schema.Struct({
  id: ChittiAgentId,
  modelSelection: ModelSelection,
});
export type ChittiAgentOpenInput = typeof ChittiAgentOpenInput.Type;

export const ChittiAgentInstructions = Schema.Struct({
  content: Schema.String,
  revision: Schema.String,
});
export type ChittiAgentInstructions = typeof ChittiAgentInstructions.Type;

export const ChittiAgentSaveInstructionsInput = Schema.Struct({
  id: ChittiAgentId,
  content: Schema.String,
  expectedRevision: Schema.String,
});
export type ChittiAgentSaveInstructionsInput = typeof ChittiAgentSaveInstructionsInput.Type;

export const ChittiAgentSaveInstructionsResult = Schema.Struct({
  ...ChittiAgentInstructions.fields,
  /** A provider reads the file when its session starts, so a reply already running keeps the old text. */
  applies: Schema.Literals(["next-message", "after-current-work"]),
});
export type ChittiAgentSaveInstructionsResult = typeof ChittiAgentSaveInstructionsResult.Type;

export class ChittiAgentError extends Schema.TaggedError<ChittiAgentError>()("ChittiAgentError", {
  reason: Schema.Literals(["invalid", "not_found", "conflict", "internal"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
