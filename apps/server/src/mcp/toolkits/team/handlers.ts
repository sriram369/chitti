import type { ChittiAgent, ChittiAgentError } from "@t3tools/contracts/chittiAgent";
import {
  type ChittiRoom,
  type ChittiRoomError,
  suggestedRoomReplyLimit,
} from "@t3tools/contracts/chittiRoom";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { agentAvatarToken, suggestedAgentAvatar } from "@t3tools/shared/agentAvatar";
import * as Effect from "effect/Effect";

import * as ChittiAgents from "../../../chitti/ChittiAgents.ts";
import * as ChittiRooms from "../../../chitti/ChittiRooms.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { resolveInteractionMode } from "../../delegatedTaskModes.ts";
import {
  assertBroadestAccess,
  assertTargetWithinLimits,
  type Caller,
  loadCaller,
  unavailable,
} from "../../threadAccess.ts";
import { TeamToolkit } from "./tools.ts";

const linkedCallers = { refused: "change this environment's agents" } as const;

const toFailure = (error: ChittiAgentError | ChittiRoomError) =>
  new OrchestratorMcpFailure({
    code: error.reason === "internal" ? "orchestration_error" : "invalid_request",
    message: error.message,
  });

const describe = (agent: ChittiAgent, { scope, caller }: Pick<Caller, "scope" | "caller">) => ({
  agentId: agent.id,
  name: agent.name,
  designation: agent.designation,
  you: caller !== undefined && caller.projectId === agent.projectId,
  archived: agent.archivedAt !== null,
  link:
    agent.threadId === null
      ? null
      : McpInvocationContext.threadLinkFor(scope, agent.threadId, agent.name),
});

const describeRoom = ({ id, name, members }: ChittiRoom) => ({
  roomId: id,
  name,
  agentIds: members.map(({ agentId }) => agentId),
});

const openRooms = ChittiRooms.ChittiRooms.pipe(
  Effect.flatMap((rooms) => rooms.list),
  Effect.map(({ rooms }) => ({ rooms: rooms.filter(({ archivedAt }) => archivedAt === null) })),
  Effect.mapError(toFailure),
);

export const layer = McpToolAccess.toLayer(TeamToolkit, {
  team_list: McpToolAccess.reads(() =>
    Effect.gen(function* () {
      const agents = yield* ChittiAgents.ChittiAgents;
      const caller = yield* loadCaller();
      const listed = yield* agents.list.pipe(Effect.mapError(toFailure));
      const { rooms } = yield* openRooms;
      return {
        agents: listed.agents.map((agent) => describe(agent, caller)),
        rooms: rooms.map(describeRoom),
      };
    }),
  ),
  team_read: McpToolAccess.reads(({ agentId }) =>
    ChittiAgents.ChittiAgents.pipe(
      Effect.flatMap((agents) => agents.readInstructions({ id: agentId })),
      Effect.map(({ content, revision }) => ({ instructions: content, revision })),
      Effect.mapError(toFailure),
    ),
  ),
  team_hire: McpToolAccess.writes(
    ({ name, designation, brief }) =>
      Effect.gen(function* () {
        const agents = yield* ChittiAgents.ChittiAgents;
        const context = yield* loadCaller();
        if (context.caller === undefined) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "Only an agent in a Chitti chat can hire, because the new one uses its model.",
          });
        }
        yield* resolveInteractionMode(context.limits.interactionMode, "default");
        const { agents: known } = yield* agents.list.pipe(Effect.mapError(toFailure));
        const hired = yield* agents
          .create(
            {
              name,
              designation,
              avatar: agentAvatarToken(suggestedAgentAvatar(known.length)),
              ...(brief === undefined ? {} : { brief }),
              modelSelection: context.caller.modelSelection,
              sayHello: true,
            },
            context.limits.runtimeMode,
          )
          .pipe(Effect.mapError(toFailure));
        return describe(hired, context);
      }),
    { linkedCallers },
  ),
  team_update: McpToolAccess.writes(
    ({ agentId, name, designation, instructions, archived }) =>
      Effect.gen(function* () {
        const agents = yield* ChittiAgents.ChittiAgents;
        const context = yield* loadCaller();
        const listed = yield* agents.list.pipe(Effect.mapError(toFailure));
        let agent = listed.agents.find((candidate) => candidate.id === agentId);
        if (agent === undefined) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "This agent no longer exists. Call `team_list`.",
          });
        }
        // Instructions steer a chat that may do more than this one without asking.
        const chat =
          agent.threadId === null
            ? null
            : yield* context.threads
                .getThreadShell(agent.threadId)
                .pipe(Effect.mapError(unavailable));
        if (chat !== null) yield* assertTargetWithinLimits(context.limits, chat);
        else yield* assertBroadestAccess(context, "change an agent that has no chat yet");

        if (archived === true && context.caller?.projectId === agent.projectId) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "You cannot archive yourself. The user can do it in the Agents list.",
          });
        }
        if (archived === false && agent.archivedAt !== null) {
          const modelSelection = chat?.modelSelection ?? context.caller?.modelSelection;
          if (modelSelection === undefined) {
            return yield* new OrchestratorMcpFailure({
              code: "invalid_request",
              message: "This agent has no chat to bring back. The user can restore it in Agents.",
            });
          }
          agent = yield* agents
            .restore({ id: agentId, modelSelection })
            .pipe(Effect.mapError(toFailure));
        }
        if (instructions !== undefined) {
          yield* agents
            .saveInstructions({
              id: agentId,
              content: instructions.text,
              expectedRevision: instructions.revision,
            })
            .pipe(Effect.mapError(toFailure));
        }
        // A rename rewrites the first lines of the instructions, which changes their revision.
        if (name !== undefined || designation !== undefined) {
          agent = yield* agents
            .update({ id: agentId, name, designation })
            .pipe(Effect.mapError(toFailure));
        }
        if (archived === true && agent.archivedAt === null) {
          agent = yield* agents.archive({ id: agentId }).pipe(Effect.mapError(toFailure));
        }
        return describe(agent, context);
      }),
    { linkedCallers },
  ),
  team_room: McpToolAccess.writes(
    ({ name, agentIds }) =>
      Effect.gen(function* () {
        const rooms = yield* ChittiRooms.ChittiRooms;
        const { limits } = yield* loadCaller();
        yield* resolveInteractionMode(limits.interactionMode, "default");
        const room = yield* rooms
          .create({ name, agentIds, replyLimit: suggestedRoomReplyLimit(agentIds.length) })
          .pipe(Effect.mapError(toFailure));
        return describeRoom(room);
      }),
    { linkedCallers },
  ),
  team_room_update: McpToolAccess.writes(
    ({ roomId, name, add = [], remove = [] }) =>
      Effect.gen(function* () {
        const rooms = yield* ChittiRooms.ChittiRooms;
        const { limits } = yield* loadCaller();
        yield* resolveInteractionMode(limits.interactionMode, "default");
        const room = (yield* openRooms).rooms.find(({ id }) => id === roomId);
        if (room === undefined) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "This meeting room is not in the user's list. Call `team_list`.",
          });
        }
        const members = new Set(room.members.map(({ agentId }) => agentId));
        for (const agentId of add) members.add(agentId);
        for (const agentId of remove) members.delete(agentId);
        const changed = yield* rooms
          .update({ id: roomId, name, agentIds: [...members] })
          .pipe(Effect.mapError(toFailure));
        return describeRoom(changed);
      }),
    { linkedCallers },
  ),
});
