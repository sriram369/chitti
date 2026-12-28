import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { ProviderAccountApps } from "@t3tools/provider-core/server/driver";
import type { ClaudeSettings } from "@t3tools/contracts/settings";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as LaunchedChild from "../process/launchedChild.ts";
import { buildClaudeCapabilitiesProbeQueryOptions } from "./ClaudeProvider.ts";
import { resolveClaudeSdkExecutablePath } from "./Drivers/ClaudeExecutable.ts";
import { hasClaudeManagedMcpConfig, makeClaudeEnvironment } from "./Drivers/ClaudeHome.ts";

const ACCOUNT_APP = /^claude\.ai (.+)$/;

class ClaudeAccountAppsError extends Schema.TaggedError<ClaudeAccountAppsError>()(
  "ClaudeAccountAppsError",
  { cause: Schema.Defect() },
) {}

/**
 * The apps this Claude login has connected on claude.ai. Asks Claude Code itself, without a prompt,
 * so it uses nothing of the plan.
 */
export const readClaudeAccountApps = Effect.fn("readClaudeAccountApps")(
  function* (settings: ClaudeSettings, environment: NodeJS.ProcessEnv, cwd: string) {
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
    const { account } = yield* ask(() => claude.initializationResult());
    if (account?.email === undefined) {
      return { signedIn: false, connected: [] } satisfies ProviderAccountApps;
    }
    // The list is empty until Claude has fetched it, and stays empty for an account without apps.
    const servers = yield* ask(() => claude.mcpServerStatus()).pipe(
      Effect.repeat({
        until: (all) => all.length > 0 && all.every(({ status }) => status !== "pending"),
        schedule: Schedule.max([Schedule.spaced("400 millis"), Schedule.recurs(15)]),
      }),
      Effect.andThen(ask(() => claude.mcpServerStatus())),
    );
    return {
      signedIn: true,
      connected: servers.flatMap(({ name, status }) => {
        const app = ACCOUNT_APP.exec(name)?.[1];
        return app !== undefined && status === "connected" ? [app] : [];
      }),
    } satisfies ProviderAccountApps;
  },
  Effect.timeout("20 seconds"),
  Effect.scoped,
);
