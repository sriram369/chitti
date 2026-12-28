/**
 * Agents: a name, a designation and an instructions file, kept by `chitti-core`, joined to the
 * project and thread the rest of the server already knows how to run.
 */
import {
  ChittiAgent,
  type ChittiAgentCreateInput,
  ChittiAgentError,
  ChittiAgentInstructions,
  type ChittiAgentLastMessageInput,
  ChittiAgentLastMessageResult,
  type ChittiAgentListResult,
  type ChittiAgentOpenInput,
  type ChittiAgentSaveInstructionsInput,
  type ChittiAgentSaveInstructionsResult,
  type ChittiAgentTarget,
  type ChittiAgentUpdateInput,
} from "@t3tools/contracts/chittiAgent";
import { ChittiRoomRecord } from "@t3tools/contracts/chittiRoom";
import {
  type ChittiAgentId,
  CommandId,
  MessageId,
  ProjectId,
  type ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  isRuntimeModeAbove,
  type RuntimeMode,
} from "@t3tools/contracts/providerPolicy";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ChittiCore from "./ChittiCore.ts";

/** Enough for one line in a list, without sending whole replies for every agent. */
const PREVIEW_LENGTH = 400;
const HELLO_PROMPT = `You have just joined, and this chat is empty. Write its first message.
- Greet the person, and say your name and your job in one short sentence.
- Then ask one easy question about what they would like you to start with.
- Three short sentences at most, in plain words. No lists and no headings.
- Do not use tools or read files, and do not mention this note.`;
const WAIT_FOR_WORK_MS = 24 * 60 * 60 * 1_000;

export class ChittiAgents extends Context.Service<
  ChittiAgents,
  {
    readonly list: Effect.Effect<ChittiAgentListResult, ChittiAgentError>;
    readonly subscribeList: () => Stream.Stream<ChittiAgentListResult, ChittiAgentError>;
    readonly lastMessage: (
      input: ChittiAgentLastMessageInput,
    ) => Effect.Effect<ChittiAgentLastMessageResult, ChittiAgentError>;
    readonly create: (
      input: ChittiAgentCreateInput,
      /** The most its chat may do without asking, when that is less than the person's default. */
      modeCeiling?: RuntimeMode,
    ) => Effect.Effect<ChittiAgent, ChittiAgentError>;
    readonly update: (
      input: ChittiAgentUpdateInput,
    ) => Effect.Effect<ChittiAgent, ChittiAgentError>;
    /** Returns the agent with a chat, making the project or thread when either is missing. */
    readonly open: (input: ChittiAgentOpenInput) => Effect.Effect<ChittiAgent, ChittiAgentError>;
    /** Takes the agent off the list. Its folder, instructions and chat are kept. */
    readonly archive: (input: ChittiAgentTarget) => Effect.Effect<ChittiAgent, ChittiAgentError>;
    readonly restore: (input: ChittiAgentOpenInput) => Effect.Effect<ChittiAgent, ChittiAgentError>;
    readonly readInstructions: (
      input: ChittiAgentTarget,
    ) => Effect.Effect<ChittiAgentInstructions, ChittiAgentError>;
    readonly saveInstructions: (
      input: ChittiAgentSaveInstructionsInput,
    ) => Effect.Effect<ChittiAgentSaveInstructionsResult, ChittiAgentError>;
    /** The agent and the project it works in, which a thread of its own can start in. */
    readonly workplace: (
      id: ChittiAgentId,
    ) => Effect.Effect<
      { readonly agent: ChittiAgent; readonly projectId: ProjectId },
      ChittiAgentError
    >;
  }
>()("chitti/chitti/ChittiAgents") {}

const AgentList = Schema.Array(ChittiAgent);
const RoomList = Schema.Array(ChittiRoomRecord);

const fromCore = (error: ChittiCore.ChittiCoreError): ChittiAgentError =>
  error._tag === "ChittiCoreRefusedError"
    ? new ChittiAgentError({ reason: ChittiCore.recordReason(error), message: error.reply })
    : new ChittiAgentError({
        reason: "internal",
        message:
          "Chitti could not reach its records. Try again, and restart the app if it keeps happening.",
        cause: error,
      });

const failed = (message: string) => (cause: unknown) =>
  new ChittiAgentError({ reason: "internal", message, cause });

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const core = yield* ChittiCore.ChittiCore;
  const projects = yield* ProjectService.ProjectService;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const random = yield* SecureRandom.SecureRandom;
  // Every change re-emits the whole list, so slow subscribers need only the newest signal.
  const changes = yield* PubSub.sliding<void>(1);
  // Two windows opening the same new agent must not each make it a chat.
  const opening = yield* Semaphore.make(1);
  const pendingReloads = yield* FiberMap.make<ThreadId>();

  const commandId = random.uuidV4().pipe(
    Effect.map((id) => CommandId.make(id)),
    Effect.orDie,
  );
  const ask = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    core.request(method, params, result).pipe(Effect.mapError(fromCore));
  const change = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    ask(method, params, result).pipe(Effect.tap(() => PubSub.publish(changes, undefined)));

  const list = ask("agents.list", {}, AgentList).pipe(Effect.map((agents) => ({ agents })));

  const get = Effect.fnUntraced(function* (id: ChittiAgentId) {
    const agent = (yield* list).agents.find((candidate) => candidate.id === id);
    if (agent !== undefined) return agent;
    return yield* new ChittiAgentError({
      reason: "not_found",
      message: "This agent no longer exists.",
    });
  });

  const subscribeList: ChittiAgents["Service"]["subscribeList"] = () =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(list),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => list)),
        );
      }),
    );

  const lastMessage: ChittiAgents["Service"]["lastMessage"] = Effect.fn("ChittiAgents.lastMessage")(
    function* ({ id }) {
      const { threadId } = yield* get(id);
      if (threadId === null) return { message: null };
      const rows = yield* sql<{ role: string; text: string | null; sentAt: string }>`
        SELECT role,
          substr(json_extract(payload_json, '$.text'), 1, ${PREVIEW_LENGTH}) AS text,
          updated_at AS "sentAt"
        FROM orchestration_v2_projection_messages
          INDEXED BY orchestration_v2_projection_messages_thread_created_idx
        WHERE thread_id = ${threadId} AND streaming = 0 AND role IN ('user', 'assistant')
          AND json_extract(payload_json, '$.notification') IS NULL
        ORDER BY created_at DESC, message_id DESC
        LIMIT 1
      `.pipe(Effect.mapError(failed("The last message could not be read.")));
      const row = rows[0];
      return {
        message:
          row === undefined
            ? null
            : { fromUser: row.role === "user", text: row.text ?? "", sentAt: row.sentAt },
      };
    },
  );

  const ensureProject = Effect.fn("ChittiAgents.ensureProject")(function* (agent: ChittiAgent) {
    if (agent.projectId !== null) {
      const existing = yield* projects.getById(agent.projectId);
      if (Option.isSome(existing)) return existing.value;
    }
    const { project } = yield* projects.bootstrap({
      commandId: yield* commandId,
      projectId: ProjectId.make(yield* random.uuidV4().pipe(Effect.orDie)),
      title: agent.name,
      workspaceRoot: agent.folder,
    });
    return project;
  });

  const workplace: ChittiAgents["Service"]["workplace"] = Effect.fn("ChittiAgents.workplace")(
    function* (id) {
      const agent = yield* get(id);
      const project = yield* ensureProject(agent).pipe(
        Effect.mapError(failed(`${agent.name}'s folder could not be opened.`)),
      );
      return { agent, projectId: project.id };
    },
  );

  const open: ChittiAgents["Service"]["open"] = Effect.fn("ChittiAgents.open")(function* ({
    id,
    modelSelection,
  }) {
    return yield* opening.withPermits(1)(ensureChat(id, modelSelection));
  });

  const ensureChat = Effect.fn("ChittiAgents.ensureChat")(function* (
    id: ChittiAgentId,
    modelSelection: ModelSelection,
    modeCeiling?: RuntimeMode,
  ) {
    const agent = yield* get(id);
    const unavailable = failed(`${agent.name}'s chat could not be opened. Try again.`);
    if (agent.threadId !== null) {
      const shell = yield* threads
        .getThreadShell(agent.threadId)
        .pipe(Effect.mapError(unavailable));
      if (shell !== null) {
        if (shell.archivedAt != null) {
          yield* threads
            .dispatch({
              type: "thread.unarchive",
              commandId: yield* commandId,
              threadId: agent.threadId,
            })
            .pipe(Effect.mapError(unavailable));
        }
        return agent;
      }
    }
    const project = yield* ensureProject(agent).pipe(Effect.mapError(unavailable));
    const settings = yield* serverSettings.getSettings.pipe(Effect.mapError(unavailable));
    const defaultMode = resolveProjectSettings(settings, project.id, project).settings
      .defaultRuntimeMode;
    const launched = yield* threadLaunch
      .launch({
        commandId: yield* commandId,
        projectId: project.id,
        title: agent.name,
        titleRenamed: true,
        modelSelection,
        interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
        runtimeMode:
          modeCeiling !== undefined && isRuntimeModeAbove(defaultMode, modeCeiling)
            ? modeCeiling
            : defaultMode,
        workspaceStrategy: { type: "root" },
        createdBy: "user",
        creationSource: "web",
      })
      .pipe(Effect.mapError(unavailable));
    return yield* change(
      "agents.link",
      { id: agent.id, projectId: project.id, threadId: launched.threadId },
      ChittiAgent,
    );
  });

  /** People see one quiet line and then the agent's hello, never the note that asks for it. */
  const askForHello = Effect.fn("ChittiAgents.askForHello")(
    function* (agent: ChittiAgent) {
      if (agent.threadId === null) return;
      yield* threads.dispatch({
        type: "message.dispatch",
        commandId: yield* commandId,
        threadId: agent.threadId,
        messageId: MessageId.make(yield* random.uuidV4().pipe(Effect.orDie)),
        text: HELLO_PROMPT,
        notification: {
          source: { kind: "system" },
          outcome: "completed",
          summary: `${agent.name} joined`,
        },
        attachments: [],
        dispatchMode: { type: "queue_after_active" },
        createdBy: "agent",
        creationSource: "server",
      });
    },
    Effect.ignoreCause({ log: true }),
  );

  const create: ChittiAgents["Service"]["create"] = Effect.fn("ChittiAgents.create")(function* (
    { modelSelection, sayHello = false, ...input },
    modeCeiling,
  ) {
    const saved = yield* change("agents.create", input, ChittiAgent);
    const agent = yield* opening
      .withPermits(1)(ensureChat(saved.id, modelSelection, modeCeiling))
      .pipe(
        Effect.catch((error) =>
          Effect.gen(function* () {
            yield* Effect.logWarning("A new agent has no chat yet", { agentId: saved.id, error });
            // The person sees it in the list, and opening it tries again.
            if (modeCeiling === undefined) return saved;
            // That retry would not know the ceiling, so an agent's hire works at once or not at all.
            yield* change("agents.archive", { id: saved.id }, ChittiAgent);
            return yield* error;
          }),
        ),
      );
    if (sayHello) yield* askForHello(agent);
    return agent;
  });

  const update: ChittiAgents["Service"]["update"] = Effect.fn("ChittiAgents.update")(
    function* (input) {
      const before = yield* get(input.id);
      const agent = yield* change("agents.update", input, ChittiAgent);
      if (agent.name !== before.name) {
        yield* Effect.gen(function* () {
          if (agent.threadId !== null) {
            yield* threads.dispatch({
              type: "thread.metadata.update",
              commandId: yield* commandId,
              threadId: agent.threadId,
              title: agent.name,
            });
          }
          if (agent.projectId !== null) {
            yield* projects.update({
              commandId: yield* commandId,
              projectId: agent.projectId,
              title: agent.name,
            });
          }
        }).pipe(Effect.ignoreCause({ log: true }));
      }
      if (agent.name !== before.name || agent.designation !== before.designation) {
        yield* reloadInstructions(agent);
      }
      return agent;
    },
  );

  const archive: ChittiAgents["Service"]["archive"] = Effect.fn("ChittiAgents.archive")(
    function* (input) {
      const agent = yield* change("agents.archive", input, ChittiAgent);
      if (agent.threadId !== null) {
        yield* threads
          .dispatch({
            type: "thread.archive",
            commandId: yield* commandId,
            threadId: agent.threadId,
          })
          .pipe(Effect.ignoreCause({ log: true }));
      }
      return agent;
    },
  );

  const restore: ChittiAgents["Service"]["restore"] = Effect.fn("ChittiAgents.restore")(function* ({
    id,
    modelSelection,
  }) {
    yield* change("agents.restore", { id }, ChittiAgent);
    return yield* open({ id, modelSelection });
  });

  const readInstructions: ChittiAgents["Service"]["readInstructions"] = ({ id }) =>
    ask("agents.readInstructions", { id }, ChittiAgentInstructions);

  /** Ends the chat's idle sessions, so the next message starts one that reads the new text. */
  const endIdleSessions = Effect.fn("ChittiAgents.endIdleSessions")(function* (threadId: ThreadId) {
    const { providerSessions } = yield* threads.getThreadRecords(threadId, ["providerSessions"]);
    for (const session of providerSessions) {
      if (session.status === "stopped" || session.status === "error") continue;
      yield* threads.dispatch({
        type: "provider-session.detach",
        commandId: yield* commandId,
        threadId,
        providerSessionId: session.id,
        reason: "The agent's instructions changed.",
      });
    }
  });

  const reloadThread = Effect.fn("ChittiAgents.reloadThread")(
    function* (threadId: ThreadId) {
      const shell = yield* threads.getThreadShell(threadId);
      if (shell === null) return "next-message" as const;
      if (shell.activeRunId === null) {
        yield* endIdleSessions(threadId);
        return "next-message" as const;
      }
      // Ending the session now would cut the reply off, so wait until the chat is quiet.
      yield* Effect.gen(function* () {
        let runId = shell.activeRunId;
        while (runId !== null) {
          yield* threads.waitForThread({
            projectId: shell.projectId,
            threadId,
            runId,
            timeoutMs: WAIT_FOR_WORK_MS,
          });
          runId = (yield* threads.getThreadShell(threadId))?.activeRunId ?? null;
        }
        yield* endIdleSessions(threadId);
      }).pipe(Effect.ignoreCause({ log: true }), FiberMap.run(pendingReloads, threadId));
      return "after-current-work" as const;
    },
    // The text is saved either way, and a session that ends for any reason reads it.
    Effect.catchCause((cause) =>
      Effect.logWarning("An agent's session could not be restarted for new instructions", {
        cause,
      }).pipe(Effect.as("after-current-work" as const)),
    ),
  );

  /** Every thread the agent works in reads the same file: its chat and its meeting rooms. */
  const reloadInstructions = Effect.fn("ChittiAgents.reloadInstructions")(function* (
    agent: ChittiAgent,
  ) {
    const rooms = yield* ask("rooms.list", {}, RoomList);
    const threadIds = [
      agent.threadId,
      ...rooms.flatMap((room) =>
        room.members
          .filter((member) => member.agentId === agent.id)
          .map(({ threadId }) => threadId),
      ),
    ].filter((threadId) => threadId !== null);
    const applied = yield* Effect.forEach(threadIds, reloadThread);
    return applied.find((when) => when === "after-current-work") ?? "next-message";
  });

  const saveInstructions: ChittiAgents["Service"]["saveInstructions"] = Effect.fn(
    "ChittiAgents.saveInstructions",
  )(function* (input) {
    const agent = yield* get(input.id);
    const saved = yield* ask("agents.saveInstructions", input, ChittiAgentInstructions);
    return { ...saved, applies: yield* reloadInstructions(agent) };
  });

  return ChittiAgents.of({
    list,
    subscribeList,
    lastMessage,
    create,
    update,
    open,
    archive,
    restore,
    readInstructions,
    saveInstructions,
    workplace,
  });
});

export const layer = Layer.effect(ChittiAgents, make);
