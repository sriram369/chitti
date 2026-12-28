import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type {
  ProviderAccountAppRead,
  ProviderAccountApps,
} from "@t3tools/provider-core/server/driver";
import { ProviderAccountAppReadError } from "@t3tools/provider-core/server/errors";
import type { ClaudeSettings } from "@t3tools/contracts/settings";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as RcRef from "effect/RcRef";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as LaunchedChild from "../process/launchedChild.ts";
import { buildClaudeCapabilitiesProbeQueryOptions } from "./ClaudeProvider.ts";
import { resolveClaudeSdkExecutablePath } from "./Drivers/ClaudeExecutable.ts";
import { hasClaudeManagedMcpConfig, makeClaudeEnvironment } from "./Drivers/ClaudeHome.ts";

const ACCOUNT_APP = /^claude\.ai (.+)$/;
/** Long enough to look through a few weeks of a calendar without starting Claude Code each time. */
const KEPT_OPEN = "2 minutes";

class ClaudeAccountAppsError extends Schema.TaggedError<ClaudeAccountAppsError>()(
  "ClaudeAccountAppsError",
  { cause: Schema.Defect() },
) {}

/** Claude Code answers this without a model turn, but the SDK has no named method for it yet. */
interface DirectCalls {
  readonly request?: (request: {
    readonly subtype: "mcp_call";
    readonly tool: string;
    readonly arguments: Readonly<Record<string, unknown>>;
    readonly result_not_for_model: true;
  }) => Promise<unknown>;
}
const DIRECT_CALLS = "mcp_call_result_not_for_model_v1";
const hasDirectCalls = Schema.is(
  Schema.Struct({
    capabilities: Schema.Array(Schema.String).check(
      Schema.makeFilter((all: ReadonlyArray<string>) => all.includes(DIRECT_CALLS)),
    ),
  }),
);

const decodeAnswer = Schema.decodeUnknownOption(
  Schema.Struct({
    response: Schema.Struct({
      isError: Schema.optionalKey(Schema.Boolean),
      structuredContent: Schema.optionalKey(Schema.Unknown),
      content: Schema.optionalKey(Schema.Array(Schema.Unknown)),
    }),
  }),
);
const decodeText = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
);
const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** Claude Code with the account's own apps and nothing else. No prompt ever reaches the model. */
const openClaude = Effect.fn("openClaudeAccountApps")(function* (
  settings: ClaudeSettings,
  environment: NodeJS.ProcessEnv,
  cwd: string,
) {
  const claudeEnvironment = yield* makeClaudeEnvironment(settings, environment);
  const platform = yield* HostProcess.Platform;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const abortController = yield* Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) => Effect.sync(() => controller.abort()),
  );
  const options = buildClaudeCapabilitiesProbeQueryOptions({
    executablePath: yield* resolveClaudeSdkExecutablePath(settings.binaryPath, claudeEnvironment),
    abortController,
    environment: claudeEnvironment,
    cwd,
    managedMcpConfig: yield* hasClaudeManagedMcpConfig(),
    spawnVia:
      platform === "win32"
        ? "launcher-thread"
        : platform === "linux"
          ? LaunchedChild.makeLaunch(spawner)
          : undefined,
  });
  const { query } = yield* Effect.tryPromise({
    try: () => import("@anthropic-ai/claude-agent-sdk"),
    catch: (cause) => new ClaudeAccountAppsError({ cause }),
  });
  const claude = query({
    // oxlint-disable-next-line require-yield -- never yields, so no prompt reaches the API
    prompt: (async function* (): AsyncGenerator<SDKUserMessage> {
      await new Promise<void>((resolve) => {
        abortController.signal.addEventListener("abort", () => resolve(), { once: true });
      });
    })(),
    options: {
      ...options,
      // Only the account's own apps: no settings files, so none of the servers named there start.
      settingSources: [],
      // Strict mode would leave the account's apps out as well.
      strictMcpConfig: false,
      env: { ...options.env, ENABLE_CLAUDEAI_MCP_SERVERS: undefined },
    },
  });
  const ask = <A>(run: () => Promise<A>) =>
    Effect.tryPromise({ try: run, catch: (cause) => new ClaudeAccountAppsError({ cause }) });
  const started = yield* ask(() => claude.initializationResult());
  const signedIn = started.account?.email !== undefined;
  const status = ask(() => claude.mcpServerStatus());
  // The list is empty until Claude has fetched it, and stays empty for an account without apps.
  if (signedIn) {
    yield* status.pipe(
      Effect.repeat({
        until: (all) => all.length > 0 && all.every((server) => server.status !== "pending"),
        schedule: Schedule.max([Schedule.spaced("400 millis"), Schedule.recurs(15)]),
      }),
    );
  }
  const { request } = claude as DirectCalls;
  return {
    signedIn,
    connected: status.pipe(
      Effect.map((servers) =>
        servers.flatMap((server) => {
          const app = ACCOUNT_APP.exec(server.name)?.[1];
          return app !== undefined && server.status === "connected" ? [app] : [];
        }),
      ),
    ),
    call:
      request === undefined || !hasDirectCalls(started)
        ? undefined
        : (input: ProviderAccountAppRead) =>
            ask(() =>
              request.call(claude, {
                subtype: "mcp_call",
                tool: `mcp__claude_ai_${input.app.replaceAll(" ", "_")}__${input.tool}`,
                arguments: input.arguments,
                result_not_for_model: true,
              }),
            ),
  };
});

/** The apps this Claude login has connected on claude.ai. */
export const readClaudeAccountApps = Effect.fn("readClaudeAccountApps")(
  function* (settings: ClaudeSettings, environment: NodeJS.ProcessEnv, cwd: string) {
    const claude = yield* openClaude(settings, environment, cwd);
    return {
      signedIn: claude.signedIn,
      connected: claude.signedIn ? yield* claude.connected : [],
    } satisfies ProviderAccountApps;
  },
  Effect.timeout("20 seconds"),
  Effect.scoped,
);

/** What the app sent back: its structured answer, or the JSON it wrote as text. */
function answerOf(value: unknown): Option.Option<unknown> {
  return Option.flatMap(decodeAnswer(value), ({ response }) => {
    if (response.isError === true) return Option.none();
    if (response.structuredContent !== undefined) return Option.some(response.structuredContent);
    const text = (response.content ?? [])
      .flatMap((part) => Option.toArray(decodeText(part)))
      .map((part) => part.text)
      .join("");
    return decodeJson(text);
  });
}

/** Keeps one Claude Code open while someone looks, so only the first answer takes a second. */
export const makeClaudeAccountAppReader = Effect.fn("makeClaudeAccountAppReader")(function* (
  settings: ClaudeSettings,
  environment: NodeJS.ProcessEnv,
  cwd: string,
) {
  const failed = (reason: ProviderAccountAppReadError["reason"], detail: string, cause?: unknown) =>
    new ProviderAccountAppReadError({
      reason,
      detail,
      ...(cause === undefined ? {} : { cause }),
    });
  const unreachable = (cause: unknown) => failed("unreachable", "Claude did not answer.", cause);
  const session = yield* RcRef.make({
    acquire: openClaude(settings, environment, cwd).pipe(
      Effect.timeout("20 seconds"),
      Effect.mapError(unreachable),
    ),
    idleTimeToLive: KEPT_OPEN,
  });

  const attempt = Effect.fn("claudeAccountAppReader.attempt")(function* (
    input: ProviderAccountAppRead,
  ) {
    const claude = yield* RcRef.get(session);
    if (!claude.signedIn) return yield* failed("signed_out", "Nobody is signed in to Claude.");
    if (claude.call === undefined) {
      return yield* failed("unsupported", "This Claude Code cannot read an app directly.");
    }
    const answer = yield* claude.call(input).pipe(
      Effect.timeout("30 seconds"),
      Effect.catch((error) =>
        // Claude says no in the same way when the app refused and when it lost the app.
        claude.connected.pipe(
          Effect.timeout("10 seconds"),
          Effect.mapError(unreachable),
          Effect.flatMap((connected) =>
            Effect.fail(
              connected.includes(input.app)
                ? failed("refused", `${input.app} did not accept ${input.tool}.`, error)
                : failed("not_connected", `${input.app} is not connected.`, error),
            ),
          ),
        ),
      ),
    );
    return yield* Effect.fromOption(answerOf(answer)).pipe(
      Effect.mapError(() => failed("refused", `${input.app} did not accept ${input.tool}.`)),
    );
  }, Effect.scoped);

  /** A no to a question without anything in it is about the connection, not about the question. */
  const mayBeOver = (input: ProviderAccountAppRead, { reason }: ProviderAccountAppReadError) =>
    reason === "unreachable" || (reason === "refused" && Object.keys(input.arguments).length === 0);

  return {
    read: (input: ProviderAccountAppRead) =>
      attempt(input).pipe(
        // A kept Claude Code can have ended, or know a sign-in that has changed since.
        Effect.tapError((error) =>
          error.reason === "refused" && !mayBeOver(input, error)
            ? Effect.void
            : RcRef.invalidate(session),
        ),
        Effect.retry({ times: 1, while: (error) => mayBeOver(input, error) }),
      ),
    close: RcRef.invalidate(session),
  };
});
