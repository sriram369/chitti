import { ChittiAgentId, ChittiRoomId } from "@t3tools/contracts/baseSchemas";
import {
  CHITTI_AGENT_BRIEF_MAX_LENGTH,
  CHITTI_AGENT_DESIGNATION_MAX_LENGTH,
  CHITTI_AGENT_NAME_MAX_LENGTH,
} from "@t3tools/contracts/chittiAgent";
import { CHITTI_ROOM_NAME_MAX_LENGTH } from "@t3tools/contracts/chittiRoom";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ChittiAgents from "../../../chitti/ChittiAgents.ts";
import * as ChittiRooms from "../../../chitti/ChittiRooms.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ChittiAgents.ChittiAgents,
  ],
};

const Name = Schema.String.check(Schema.isMaxLength(CHITTI_AGENT_NAME_MAX_LENGTH));
const Designation = Schema.String.check(Schema.isMaxLength(CHITTI_AGENT_DESIGNATION_MAX_LENGTH));

const TeamAgent = Schema.Struct({
  agentId: ChittiAgentId,
  name: Schema.String,
  designation: Schema.String,
  /** This is the agent that asks. */
  you: Schema.Boolean,
  archived: Schema.Boolean,
  /** Its chat, or null until someone opens the agent. */
  link: Schema.NullOr(Schema.String),
});

const TeamRoom = Schema.Struct({
  roomId: ChittiRoomId,
  name: Schema.String,
  agentIds: Schema.Array(ChittiAgentId),
});

const ListTool = Tool.make("team_list", {
  ...shared,
  description:
    "List the user's agents, the named colleagues in Chitti's Agents list with a chat each, and their meeting rooms. Not subagents.",
  dependencies: [...shared.dependencies, ChittiRooms.ChittiRooms],
  success: Schema.Struct({ agents: Schema.Array(TeamAgent), rooms: Schema.Array(TeamRoom) }),
})
  .annotate(Tool.Title, "List agents")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const ReadTool = Tool.make("team_read", {
  ...shared,
  description: "Read one agent's instructions, its AGENTS.md.",
  parameters: Schema.Struct({ agentId: ChittiAgentId }),
  success: Schema.Struct({ instructions: Schema.String, revision: Schema.String }),
})
  .annotate(Tool.Title, "Read agent instructions")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const HireTool = Tool.make("team_hire", {
  ...shared,
  description:
    "Hire a new agent when the user asks for one. It appears in their Agents list at once and says hello in its own chat. Choose a name or job they left out. In your reply, name it by its `link`.",
  parameters: Schema.Struct({
    name: Name,
    designation: Designation.annotate({ description: "Its job in a few words." }),
    brief: Schema.optionalKey(
      Schema.String.check(Schema.isMaxLength(CHITTI_AGENT_BRIEF_MAX_LENGTH)).annotate({
        description: "What it does, in a few sentences to it. Starts its instructions.",
      }),
    ),
  }),
  success: TeamAgent,
})
  .annotate(Tool.Title, "Hire agent")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

const UpdateTool = Tool.make("team_update", {
  ...shared,
  description:
    "Change an agent when the user asks: its name, job or instructions, or take it off the list and back with `archived`. Archiving keeps its chat and files.",
  parameters: Schema.Struct({
    agentId: ChittiAgentId,
    name: Schema.optionalKey(Name),
    designation: Schema.optionalKey(Designation),
    instructions: Schema.optionalKey(
      Schema.Struct({
        text: Schema.String.annotate({ description: "The whole new text." }),
        revision: Schema.String.annotate({ description: "From `team_read`." }),
      }),
    ),
    archived: Schema.optionalKey(Schema.Boolean),
  }),
  success: TeamAgent,
})
  .annotate(Tool.Title, "Change agent")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const RoomTool = Tool.make("team_room", {
  ...shared,
  dependencies: [...shared.dependencies, ChittiRooms.ChittiRooms],
  description:
    "Set up a meeting room where the user talks with several agents. The user opens it under Meeting rooms and speaks first.",
  parameters: Schema.Struct({
    name: Schema.String.check(Schema.isMaxLength(CHITTI_ROOM_NAME_MAX_LENGTH)),
    agentIds: Schema.Array(ChittiAgentId),
  }),
  success: TeamRoom,
})
  .annotate(Tool.Title, "Set up meeting room")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

const RoomUpdateTool = Tool.make("team_room_update", {
  ...shared,
  dependencies: [...shared.dependencies, ChittiRooms.ChittiRooms],
  description:
    "Rename a meeting room, or add and remove agents in it, when the user asks. Find the room with `team_list`.",
  parameters: Schema.Struct({
    roomId: ChittiRoomId,
    name: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(CHITTI_ROOM_NAME_MAX_LENGTH))),
    add: Schema.optionalKey(Schema.Array(ChittiAgentId)),
    remove: Schema.optionalKey(Schema.Array(ChittiAgentId)),
  }),
  success: TeamRoom,
})
  .annotate(Tool.Title, "Change meeting room")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

export const TeamToolkit = Toolkit.make(
  ListTool,
  ReadTool,
  HireTool,
  UpdateTool,
  RoomTool,
  RoomUpdateTool,
);
