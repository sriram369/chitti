/**
 * Runs `chitti-core`, the Rust program that owns Chitti's own records and looks after email, and
 * asks it things.
 *
 * It talks over the child's stdin and stdout, one JSON object per line, so it opens no port. The
 * child starts with the first request and again with the next one after it dies.
 */
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as Ndjson from "effect/encoding/Ndjson";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerConfig from "../config.ts";

const PROTOCOL = 1;
const START_TIMEOUT = Duration.seconds(10);

export class ChittiCoreUnavailableError extends Schema.TaggedError<ChittiCoreUnavailableError>()(
  "ChittiCoreUnavailableError",
  {
    stage: Schema.Literals(["find", "start", "protocol", "send", "timeout", "stopped", "decode"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Chitti's records are unavailable (${this.stage}).`;
  }
}

/** The program understood the request and refused it. `reply` is written for the person. */
export class ChittiCoreRefusedError extends Schema.TaggedError<ChittiCoreRefusedError>()(
  "ChittiCoreRefusedError",
  {
    code: Schema.Literals([
      "invalid",
      "not_found",
      "conflict",
      "refused",
      "unreachable",
      "internal",
    ]),
    reply: Schema.String,
  },
) {
  override get message(): string {
    return this.reply;
  }
}

/** The records talk to no other computer, so what only email can meet does not happen there. */
export const recordReason = ({ code }: ChittiCoreRefusedError) =>
  code === "refused" || code === "unreachable" ? "internal" : code;

export type ChittiCoreError = ChittiCoreUnavailableError | ChittiCoreRefusedError;

export interface ChittiCoreProcess {
  readonly request: <A, I>(
    method: string,
    params: unknown,
    result: Schema.Codec<A, I>,
  ) => Effect.Effect<A, ChittiCoreError>;
}

/** The process that keeps the records. Email has one of its own. */
export class ChittiCore extends Context.Service<ChittiCore, ChittiCoreProcess>()(
  "chitti/chitti/ChittiCore",
) {}

const Line = Schema.Union([
  Schema.Struct({ hello: Schema.Struct({ protocol: Schema.Int, version: Schema.String }) }),
  Schema.Struct({ event: Schema.Unknown }),
  Schema.Struct({ id: Schema.String, ok: Schema.Unknown }),
  Schema.Struct({
    id: Schema.String,
    error: Schema.Struct({ code: ChittiCoreRefusedError.fields.code, message: Schema.String }),
  }),
]);
const decodeLine = Schema.decodeUnknownEffect(Line);
const encodeRequest = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const AgentList = Schema.Array(ChittiAgent);

/** The agent whose folder a chat works in, or null. An agent's chats are all in its own project. */
export const agentIn = Effect.fn("ChittiCore.agentIn")(function* (
  core: ChittiCoreProcess,
  projectId: ProjectId | null,
) {
  if (projectId === null) return null;
  const agents = yield* core.request("agents.list", {}, AgentList);
  return agents.find((agent) => agent.projectId === projectId)?.id ?? null;
});

interface Session {
  readonly handle: ChildProcessSpawner.ChildProcessHandle;
  readonly pending: Map<string, Deferred.Deferred<unknown, ChittiCoreError>>;
  readonly scope: Scope.Closeable;
  live: boolean;
}

const findBinary = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const platform = yield* HostProcess.Platform;
  const architecture = yield* HostProcess.Architecture;
  const environment = yield* HostProcess.Environment;
  const config = yield* ServerConfig.ServerConfig;
  const name = platform === "win32" ? "chitti-core.exe" : "chitti-core";
  const here = import.meta.dirname;
  const candidates = [
    ...(environment.CHITTI_CORE_PATH ? [environment.CHITTI_CORE_PATH] : []),
    // The desktop app ships both helpers in one folder and names the first one.
    ...(config.resourceMonitorPath
      ? [path.join(path.dirname(config.resourceMonitorPath), name)]
      : []),
    path.resolve(here, "resource-monitor", `${platform}-${architecture}`, name),
    path.resolve(here, "resource-monitor", name),
    path.resolve(here, "../resource-monitor", name),
    ...["../../../../native/chitti-core", "../../../native/chitti-core"].flatMap((crate) => [
      path.resolve(here, crate, "target/release", name),
      path.resolve(here, crate, "target/debug", name),
    ]),
  ];
  return Effect.gen(function* () {
    for (const candidate of candidates) {
      if (yield* fileSystem.exists(candidate).pipe(Effect.orElseSucceed(() => false))) {
        return candidate;
      }
    }
    return yield* new ChittiCoreUnavailableError({ stage: "find" });
  });
});

export const run = Effect.fn("ChittiCore.run")(function* (options: {
  readonly arguments: ReadonlyArray<string>;
  readonly requestTimeout: Duration.Duration;
  /** Something happened that nobody asked for. */
  readonly onEvent?: (event: unknown) => Effect.Effect<void>;
  /** It stopped by itself. The next request starts it again. */
  readonly onStop?: Effect.Effect<void>;
}) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const config = yield* ServerConfig.ServerConfig;
  const resolveBinary = yield* findBinary;
  const layerScope = yield* Effect.scope;
  const starting = yield* Semaphore.make(1);
  const writing = yield* Semaphore.make(1);
  let current: Session | undefined;
  let nextId = 0;

  const stop = Effect.fnUntraced(function* (session: Session, error: ChittiCoreUnavailableError) {
    session.live = false;
    if (current === session) current = undefined;
    const waiting = [...session.pending.values()];
    session.pending.clear();
    yield* Effect.forEach(waiting, (deferred) => Deferred.fail(deferred, error), { discard: true });
    yield* Scope.close(session.scope, Exit.void);
  });

  const start = Effect.fn("ChittiCore.start")(function* () {
    const binary = yield* resolveBinary;
    const scope = yield* Scope.fork(layerScope);
    const opened = Effect.gen(function* () {
      const handle = yield* spawner
        .spawn(
          ChildProcess.make(binary, options.arguments, {
            cwd: config.stateDir,
            stdin: { stream: "pipe", endOnDone: false },
            stdout: "pipe",
            stderr: "pipe",
            killSignal: "SIGTERM",
            forceKillAfter: Duration.seconds(2),
          }),
        )
        .pipe(
          Effect.mapError((cause) => new ChittiCoreUnavailableError({ stage: "start", cause })),
        );
      const session: Session = { handle, pending: new Map(), scope, live: true };
      const hello = yield* Deferred.make<void, ChittiCoreUnavailableError>();

      yield* handle.stderr.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach((line) => Effect.logWarning("chitti-core", { line: line.slice(0, 500) })),
        Effect.ignore,
        Effect.forkIn(scope),
      );
      yield* handle.stdout.pipe(
        Stream.pipeThroughChannel(Ndjson.decode({ ignoreEmptyLines: true })),
        Stream.mapEffect((value) => decodeLine(value)),
        Stream.runForEach((line) => {
          if ("hello" in line) {
            return line.hello.protocol === PROTOCOL
              ? Deferred.succeed(hello, undefined)
              : Deferred.fail(hello, new ChittiCoreUnavailableError({ stage: "protocol" }));
          }
          if ("event" in line) return options.onEvent?.(line.event) ?? Effect.void;
          const deferred = session.pending.get(line.id);
          session.pending.delete(line.id);
          if (deferred === undefined) return Effect.void;
          return "error" in line
            ? Deferred.fail(
                deferred,
                new ChittiCoreRefusedError({ code: line.error.code, reply: line.error.message }),
              )
            : Deferred.succeed(deferred, line.ok);
        }),
        Effect.exit,
        Effect.flatMap((exit) => {
          const error = new ChittiCoreUnavailableError({
            stage: "stopped",
            ...(Exit.isFailure(exit) ? { cause: Cause.squash(exit.cause) } : {}),
          });
          return Effect.andThen(
            Deferred.fail(hello, error),
            // Closing the session's scope from a fiber inside it would wait on itself.
            stop(session, error).pipe(
              Effect.andThen(options.onStop ?? Effect.void),
              Effect.forkIn(layerScope),
            ),
          );
        }),
        Effect.forkIn(scope),
      );
      yield* Deferred.await(hello).pipe(
        Effect.timeoutOrElse({
          duration: START_TIMEOUT,
          orElse: () => Effect.fail(new ChittiCoreUnavailableError({ stage: "timeout" })),
        }),
      );
      return session;
    });
    return yield* opened.pipe(
      Scope.provide(scope),
      Effect.onError(() => Scope.close(scope, Exit.void)),
    );
  });

  const session = starting.withPermits(1)(
    Effect.suspend(() =>
      current?.live === true
        ? Effect.succeed(current)
        : start().pipe(
            Effect.tap((started) =>
              Effect.sync(() => {
                current = started;
              }),
            ),
          ),
    ),
  );

  const request: ChittiCoreProcess["request"] = Effect.fn("ChittiCore.request")(
    function* (method, params, result) {
      yield* Effect.annotateCurrentSpan({ "chitti.method": method });
      const active = yield* session;
      const id = String(++nextId);
      const deferred = yield* Deferred.make<unknown, ChittiCoreError>();
      const line = yield* encodeRequest({ id, method, params }).pipe(
        Effect.mapError((cause) => new ChittiCoreUnavailableError({ stage: "send", cause })),
      );
      active.pending.set(id, deferred);
      const answer = yield* writing
        .withPermits(1)(
          Stream.run(Stream.encodeText(Stream.make(`${line}\n`)), active.handle.stdin),
        )
        .pipe(
          Effect.mapError((cause) => new ChittiCoreUnavailableError({ stage: "send", cause })),
          Effect.andThen(
            // It can stop between the lookup above and the write, after its waiters were failed.
            Effect.suspend(() =>
              active.live
                ? Deferred.await(deferred)
                : Effect.fail(new ChittiCoreUnavailableError({ stage: "stopped" })),
            ),
          ),
          Effect.timeoutOrElse({
            duration: options.requestTimeout,
            orElse: () => Effect.fail(new ChittiCoreUnavailableError({ stage: "timeout" })),
          }),
          Effect.ensuring(Effect.sync(() => active.pending.delete(id))),
        );
      return yield* Schema.decodeUnknownEffect(result)(answer).pipe(
        Effect.mapError((cause) => new ChittiCoreUnavailableError({ stage: "decode", cause })),
      );
    },
  );

  return { request } satisfies ChittiCoreProcess;
});

export const layer = Layer.effect(
  ChittiCore,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const path = yield* Path.Path;
    return ChittiCore.of(
      yield* run({
        arguments: [
          "--database",
          path.join(config.stateDir, "chitti.sqlite"),
          "--agents-dir",
          path.join(config.baseDir, "agents"),
        ],
        requestTimeout: Duration.seconds(15),
      }),
    );
  }),
);
