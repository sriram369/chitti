/**
 * Meeting rooms: one conversation between the person and several agents.
 *
 * `chitti-core` keeps the rooms and what was said. Each agent takes part through a thread of its
 * own in its own folder, so it follows its own instructions and its work stays readable.
 */
import {
  type ChittiAgentId,
  type ChittiRoomId,
  CommandId,
  MessageId,
  type ProjectId,
  type RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import {
  type ChittiRoom,
  type ChittiRoomCreateInput,
  type ChittiRoomEarlierInput,
  ChittiRoomError,
  type ChittiRoomListResult,
  ChittiRoomMessage,
  ChittiRoomPage,
  ChittiRoomRecord,
  type ChittiRoomSeenInput,
  type ChittiRoomSendInput,
  type ChittiRoomTarget,
  type ChittiRoomUpdateInput,
} from "@t3tools/contracts/chittiRoom";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { DEFAULT_PROVIDER_INTERACTION_MODE } from "@t3tools/contracts/providerPolicy";
import {
  SUBAGENT_RESULT_TURN_ITEM_TYPES,
  subagentResultForRun,
} from "@t3tools/provider-core/server/subagentProjection";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ChittiAgents from "./ChittiAgents.ts";
import * as ChittiCore from "./ChittiCore.ts";
import {
  isPass,
  makeRoomConversation,
  type RoomTurn,
  turnPrompt,
  withoutOwnName,
} from "./roomConversation.ts";

const PAGE_LENGTH = 100;
/** What `chitti-core` accepts for one message. */
const REPLY_MAX_LENGTH = 100_000;
// A turn can run for hours. Each look is bounded so a wait that lost its event is asked again.
const WAIT_SLICE_MS = 10 * 60 * 1_000;

export class ChittiRooms extends Context.Service<
  ChittiRooms,
  {
    readonly list: Effect.Effect<ChittiRoomListResult, ChittiRoomError>;
    readonly subscribeList: () => Stream.Stream<ChittiRoomListResult, ChittiRoomError>;
    /** The newest messages, sent again whenever one is added. */
    readonly watch: (input: ChittiRoomTarget) => Stream.Stream<ChittiRoomPage, ChittiRoomError>;
    readonly earlier: (
      input: ChittiRoomEarlierInput,
    ) => Effect.Effect<ChittiRoomPage, ChittiRoomError>;
    readonly create: (input: ChittiRoomCreateInput) => Effect.Effect<ChittiRoom, ChittiRoomError>;
    readonly update: (input: ChittiRoomUpdateInput) => Effect.Effect<ChittiRoom, ChittiRoomError>;
    /** Takes the room off the list and stops its agents. What was said is kept. */
    readonly archive: (input: ChittiRoomTarget) => Effect.Effect<ChittiRoom, ChittiRoomError>;
    readonly restore: (input: ChittiRoomTarget) => Effect.Effect<ChittiRoom, ChittiRoomError>;
    readonly send: (input: ChittiRoomSendInput) => Effect.Effect<void, ChittiRoomError>;
    readonly stop: (input: ChittiRoomTarget) => Effect.Effect<void, ChittiRoomError>;
    readonly continue: (input: ChittiRoomTarget) => Effect.Effect<void, ChittiRoomError>;
    readonly seen: (input: ChittiRoomSeenInput) => Effect.Effect<void, ChittiRoomError>;
  }
>()("chitti/chitti/ChittiRooms") {}

const AgentList = Schema.Array(ChittiAgent);
const RoomList = Schema.Array(ChittiRoomRecord);

const isRoomError = Schema.is(ChittiRoomError);

const fromCore = (error: ChittiCore.ChittiCoreError): ChittiRoomError =>
  error._tag === "ChittiCoreRefusedError"
    ? new ChittiRoomError({ reason: ChittiCore.recordReason(error), message: error.reply })
    : new ChittiRoomError({
        reason: "internal",
        message:
          "Chitti could not reach its records. Try again, and restart the app if it keeps happening.",
        cause: error,
      });

interface CurrentTurn {
  readonly projectId: ProjectId;
  readonly threadId: ThreadId;
  readonly runId: RunId;
}

interface OpenRoom {
  readonly conversation: ReturnType<typeof makeRoomConversation>;
  /** The run to interrupt when the person stops the room. */
  current: CurrentTurn | null;
  /** Stop was pressed while the turn was still being started. */
  stopRequested: boolean;
}

const make = Effect.gen(function* () {
  const core = yield* ChittiCore.ChittiCore;
  const agents = yield* ChittiAgents.ChittiAgents;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
  const random = yield* SecureRandom.SecureRandom;
  const scope = yield* Effect.scope;
  // Every change is read again in full, so slow subscribers need only the newest signal.
  const changes = yield* PubSub.sliding<void>(1);
  const openRooms = new Map<ChittiRoomId, OpenRoom>();

  const uuid = random.uuidV4().pipe(Effect.orDie);
  const commandId = uuid.pipe(Effect.map((id) => CommandId.make(id)));
  const changed = PubSub.publish(changes, undefined).pipe(Effect.asVoid);
  const ask = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    core.request(method, params, result).pipe(Effect.mapError(fromCore));
  const change = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    ask(method, params, result).pipe(Effect.tap(() => changed));

  const live = (room: ChittiRoomRecord): ChittiRoom => ({
    ...room,
    ...(openRooms.get(room.id)?.conversation.live() ?? { speaking: null, waiting: [] }),
  });

  const changeRoom = (method: string, params: unknown) =>
    change(method, params, ChittiRoomRecord).pipe(Effect.map(live));

  const list = ask("rooms.list", {}, RoomList).pipe(
    Effect.map((rooms) => ({ rooms: rooms.map(live) })),
  );

  const get = Effect.fnUntraced(function* (id: ChittiRoomId) {
    const room = (yield* ask("rooms.list", {}, RoomList)).find((candidate) => candidate.id === id);
    if (room !== undefined) return room;
    return yield* new ChittiRoomError({
      reason: "not_found",
      message: "This meeting room no longer exists.",
    });
  });

  const speakersOf = Effect.fnUntraced(function* (room: ChittiRoomRecord) {
    const known = yield* ask("agents.list", {}, AgentList);
    return room.members.flatMap(({ agentId }) => {
      const agent = known.find((candidate) => candidate.id === agentId);
      return agent === undefined || agent.archivedAt !== null ? [] : [agent];
    });
  });

  const post = (
    id: ChittiRoomId,
    message: Pick<ChittiRoomMessage, "kind" | "text"> & { readonly agentId?: ChittiAgentId },
  ) => change("rooms.post", { id, ...message }, ChittiRoomMessage);

  const interrupt = Effect.fn("ChittiRooms.interrupt")(
    function* (turn: CurrentTurn) {
      yield* threads.interruptThread({
        ...turn,
        commandId: yield* commandId,
        followRestart: true,
        reason: "The meeting was stopped",
      });
    },
    Effect.ignoreCause({ log: true }),
  );

  /** The agent's thread for this room, set up like the agent's own chat. */
  const roomThread = Effect.fn("ChittiRooms.roomThread")(function* (
    room: ChittiRoomRecord,
    agent: ChittiAgent,
    projectId: ProjectId,
    chat: OrchestrationV2ThreadShell,
  ) {
    const title = `${room.name} · ${agent.name}`;
    const linked = room.members.find((member) => member.agentId === agent.id)?.threadId ?? null;
    const shell = linked === null ? null : yield* threads.getThreadShell(linked);
    if (linked === null || shell === null || shell.deletedAt !== null) {
      const { threadId } = yield* threadLaunch.launch({
        commandId: yield* commandId,
        projectId,
        title,
        titleRenamed: true,
        modelSelection: chat.modelSelection,
        interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
        runtimeMode: chat.runtimeMode,
        workspaceStrategy: { type: "root" },
        createdBy: "system",
        creationSource: "server",
      });
      yield* change(
        "rooms.linkMember",
        { id: room.id, agentId: agent.id, threadId },
        ChittiRoomRecord,
      );
      return { projectId, threadId };
    }
    const target = { threadId: linked };
    if (shell.archivedAt != null) {
      yield* threads.dispatch({
        type: "thread.unarchive",
        commandId: yield* commandId,
        ...target,
      });
    }
    if (shell.runtimeMode !== chat.runtimeMode) {
      yield* threads.dispatch({
        type: "thread.runtime-mode.set",
        commandId: yield* commandId,
        ...target,
        runtimeMode: chat.runtimeMode,
      });
    }
    if (shell.title !== title) {
      yield* threads.dispatch({
        type: "thread.metadata.update",
        commandId: yield* commandId,
        ...target,
        title,
      });
    }
    return { projectId: shell.projectId, threadId: linked };
  });

  const waitForReply = Effect.fn("ChittiRooms.waitForReply")(function* (turn: CurrentTurn) {
    while (true) {
      const waited = yield* threads.waitForThread({
        ...turn,
        untilDelegatedWorkSettled: true,
        timeoutMs: WAIT_SLICE_MS,
      });
      if (waited.timedOut || waited.run === null) continue;
      const run = waited.resultRun ?? waited.run;
      if (run.status === "failed") {
        const { turnItems } = yield* threads.getThreadRecords(turn.threadId, ["turnItems"], {
          turnItemRunId: run.id,
          turnItemTypes: ["error"],
        });
        const error = turnItems.findLast((item) => item.type === "error");
        return { ending: "failed" as const, reason: error?.failure.message ?? "" };
      }
      if (run.status !== "completed") return { ending: "stopped" as const };
      const records = yield* threads.getThreadRecords(
        turn.threadId,
        ["messages", "turnItems", "providerTurns"],
        {
          messageRoles: ["assistant"],
          messageRunIds: [run.id],
          turnItemRunId: run.id,
          turnItemTypes: SUBAGENT_RESULT_TURN_ITEM_TYPES,
          providerTurnAttemptIds: run.activeAttemptId === null ? [] : [run.activeAttemptId],
        },
      );
      return {
        ending: "completed" as const,
        reply: subagentResultForRun(records, run).text.trim(),
      };
    }
  });

  const takeTurn = Effect.fn("ChittiRooms.takeTurn")(function* (
    id: ChittiRoomId,
    open: OpenRoom,
    { agentId, asked }: RoomTurn,
  ) {
    const room = yield* get(id);
    const speakers = yield* speakersOf(room);
    const { agent, projectId } = yield* agents.workplace(agentId);
    const chat = agent.threadId === null ? null : yield* threads.getThreadShell(agent.threadId);
    if (chat === null) {
      return yield* new ChittiRoomError({
        reason: "conflict",
        message: `${agent.name} has no chat yet. Open ${agent.name} once, then ask again.`,
      });
    }
    const unheard = yield* ask("rooms.unheard", { id, agentId }, ChittiRoomPage);
    const thread = yield* roomThread(room, agent, projectId, chat);
    if (open.stopRequested) return null;
    const sent = yield* threads.sendToThread({
      ...thread,
      commandId: yield* commandId,
      messageId: MessageId.make(yield* uuid),
      text: turnPrompt({ roomName: room.name, speaker: agent, speakers, asked, unheard }),
      attachments: [],
      modelSelection: chat.modelSelection,
      mode: "queue",
      createdBy: "system",
      creationSource: "server",
    });
    const turn = { ...thread, runId: sent.run.id };
    open.current = turn;
    if (open.stopRequested) yield* interrupt(turn);
    const result = yield* waitForReply(turn);
    if (result.ending === "failed") {
      return yield* new ChittiRoomError({
        reason: "internal",
        message: result.reason || `${agent.name} stopped before answering.`,
      });
    }
    // A failed turn is not marked, so the agent is told the same things again next time.
    const newest = unheard.messages.at(-1);
    if (newest !== undefined) {
      yield* ask("rooms.heard", { id, agentId, seq: newest.seq }, Schema.Null);
    }
    if (result.ending === "stopped") return null;
    const reply = withoutOwnName(result.reply, agent.name);
    if (isPass(reply)) return null;
    if (reply === "") {
      return yield* new ChittiRoomError({
        reason: "internal",
        message: `${agent.name} finished without a reply.`,
      });
    }
    const text = reply.slice(0, REPLY_MAX_LENGTH);
    yield* post(id, { kind: "agent", agentId, text });
    return text;
  });

  const openRoom = (id: ChittiRoomId): OpenRoom => {
    const existing = openRooms.get(id);
    if (existing !== undefined) return existing;
    const open: OpenRoom = {
      current: null,
      stopRequested: false,
      conversation: makeRoomConversation(
        {
          read: Effect.gen(function* () {
            const room = yield* get(id);
            if (room.archivedAt !== null) return null;
            return { speakers: yield* speakersOf(room), replyLimit: room.replyLimit };
          }).pipe(
            Effect.catch((error) =>
              Effect.logWarning("A meeting stopped because its room could not be read", {
                roomId: id,
                error,
              }).pipe(Effect.as(null)),
            ),
          ),
          speak: (turn) =>
            Effect.suspend(() => {
              // Reset before anything can run in between, so a stop from now on is for this turn.
              open.stopRequested = false;
              return Effect.andThen(changed, takeTurn(id, open, turn));
            }).pipe(
              Effect.catchCause((cause) => {
                if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt;
                const error = Cause.squash(cause);
                return Effect.logWarning("An agent's turn in a meeting failed", {
                  roomId: id,
                  agentId: turn.agentId,
                  cause,
                }).pipe(
                  Effect.andThen(
                    post(id, {
                      kind: "failed",
                      agentId: turn.agentId,
                      text: isRoomError(error) ? error.message : "The turn could not be started.",
                    }),
                  ),
                  Effect.ignoreCause({ log: true }),
                  Effect.as(null),
                );
              }),
              Effect.ensuring(
                Effect.sync(() => {
                  open.current = null;
                }),
              ),
            ),
          limitReached: post(id, { kind: "limit", text: "" }).pipe(
            Effect.ignoreCause({ log: true }),
          ),
          changed,
        },
        scope,
      ),
    };
    openRooms.set(id, open);
    return open;
  };

  const following = <A>(read: Effect.Effect<A, ChittiRoomError>) =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(read),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => read)),
        );
      }),
    );

  const stop: ChittiRooms["Service"]["stop"] = Effect.fn("ChittiRooms.stop")(function* ({ id }) {
    const open = openRooms.get(id);
    if (open === undefined) return;
    open.conversation.clear();
    open.stopRequested = true;
    if (open.current !== null) yield* interrupt(open.current);
    yield* changed;
  });

  const send: ChittiRooms["Service"]["send"] = Effect.fn("ChittiRooms.send")(function* ({
    id,
    text,
  }) {
    yield* post(id, { kind: "user", text });
    const speakers = yield* speakersOf(yield* get(id));
    yield* openRoom(id).conversation.heardPerson(text, speakers);
  });

  const goOn: ChittiRooms["Service"]["continue"] = Effect.fn("ChittiRooms.continue")(function* ({
    id,
  }) {
    const speakers = yield* speakersOf(yield* get(id));
    yield* openRoom(id).conversation.goOn(speakers);
  });

  return ChittiRooms.of({
    list,
    subscribeList: () => following(list),
    watch: ({ id }) =>
      following(ask("rooms.messages", { id, limit: PAGE_LENGTH }, ChittiRoomPage)).pipe(
        // Messages never change once written, so the newest one tells pages apart.
        Stream.changesWith(
          (left, right) => left.messages.at(-1)?.seq === right.messages.at(-1)?.seq,
        ),
      ),
    earlier: Effect.fn("ChittiRooms.earlier")((input) =>
      ask("rooms.messages", { ...input, limit: PAGE_LENGTH }, ChittiRoomPage),
    ),
    create: Effect.fn("ChittiRooms.create")((input) => changeRoom("rooms.create", input)),
    update: Effect.fn("ChittiRooms.update")((input) => changeRoom("rooms.update", input)),
    archive: Effect.fn("ChittiRooms.archive")((input) =>
      changeRoom("rooms.archive", input).pipe(Effect.tap(() => stop(input))),
    ),
    restore: Effect.fn("ChittiRooms.restore")((input) => changeRoom("rooms.restore", input)),
    send,
    stop,
    continue: goOn,
    seen: Effect.fn("ChittiRooms.seen")((input) =>
      change("rooms.seen", input, Schema.Null).pipe(Effect.asVoid),
    ),
  });
});

export const layer = Layer.effect(ChittiRooms, make);
