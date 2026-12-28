/**
 * The apps Chitti reaches through a tool that has its own sign-in: Google Calendar and Gmail through
 * the person's Claude account, and GitHub through `gh`.
 */
import {
  CHITTI_CLAUDE_APPS,
  ChittiAppsError,
  ChittiClaudeAppId,
  type ChittiClaudeAppsResult,
  type ChittiGitHubSignIn,
} from "@t3tools/contracts/chittiApps";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";

const GITHUB = "github.com";
const CODE = /one-time code: ([A-Z0-9]{4}-[A-Z0-9]{4})/;
/** GitHub's own limit for the code is 15 minutes. */
const SIGN_IN_TIMEOUT = "16 minutes";

export class ConnectedAccounts extends Context.Service<
  ConnectedAccounts,
  {
    readonly claudeApps: () => Effect.Effect<ChittiClaudeAppsResult, ChittiAppsError>;
    /** Ends the attempt when nobody listens any more. */
    readonly gitHubSignIn: () => Stream.Stream<ChittiGitHubSignIn>;
    readonly gitHubSignOut: () => Effect.Effect<void, ChittiAppsError>;
  }
>()("chitti/chitti/ConnectedAccounts") {}

const make = Effect.gen(function* () {
  const providers = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const gh = (...args: ReadonlyArray<string>) =>
    spawner.spawn(
      ChildProcess.make("gh", args, {
        env: { GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
        extendEnv: true,
        stdin: "ignore",
        forceKillAfter: "1 second",
      }),
    );

  const signingIn: Stream.Stream<ChittiGitHubSignIn> = Stream.unwrap(
    gh(
      "auth",
      "login",
      "--hostname",
      GITHUB,
      "--git-protocol",
      "https",
      "--skip-ssh-key",
      "--web",
    ).pipe(
      Effect.map((child) => {
        const code = child.all.pipe(
          Stream.decodeText(),
          Stream.splitLines,
          Stream.flatMap((line) => {
            const found = CODE.exec(line)?.[1];
            return found === undefined
              ? Stream.empty
              : Stream.succeed({
                  step: "code",
                  code: found,
                  url: `https://${GITHUB}/login/device`,
                } as const);
          }),
        );
        const end = Stream.fromEffect(
          child.exitCode.pipe(
            Effect.map((exit) => ({ step: exit === 0 ? "done" : "failed" }) as const),
          ),
        );
        return Stream.concat(code, end);
      }),
    ),
  ).pipe(
    Stream.interruptWhen(Effect.sleep(SIGN_IN_TIMEOUT)),
    Stream.catchCause((cause) =>
      Stream.fromEffect(
        Effect.logWarning("GitHub sign-in failed.", { cause }).pipe(
          Effect.as({ step: "failed" } as const),
        ),
      ),
    ),
    // Open to the end, because a client subscribes again to a stream that ends.
    Stream.concat(Stream.never),
  );

  return ConnectedAccounts.of({
    claudeApps: Effect.fn("ConnectedAccounts.claudeApps")(function* () {
      const instances = yield* providers.listInstances;
      const reads = instances.flatMap(({ enabled, accountApps }) =>
        enabled && accountApps !== undefined ? [accountApps] : [],
      );
      const accounts = yield* Effect.all(reads, { concurrency: 2 }).pipe(
        Effect.mapError(
          (cause) =>
            new ChittiAppsError({
              reason: "unreachable",
              message: "Claude did not answer. Try again in a moment.",
              cause,
            }),
        ),
      );
      return {
        signedIn: accounts.some(({ signedIn }) => signedIn),
        connected: ChittiClaudeAppId.literals.filter((app) =>
          accounts.some(({ connected }) => connected.includes(CHITTI_CLAUDE_APPS[app])),
        ),
      };
    }),
    gitHubSignIn: () => signingIn,
    gitHubSignOut: Effect.fn("ConnectedAccounts.gitHubSignOut")(
      function* () {
        const child = yield* gh("auth", "logout", "--hostname", GITHUB);
        return (yield* child.exitCode) === 0;
      },
      Effect.scoped,
      Effect.timeout("20 seconds"),
      Effect.catchCause((cause) =>
        Effect.logWarning("GitHub sign-out failed.", { cause }).pipe(Effect.as(false)),
      ),
      Effect.filterOrFail(
        (signedOut) => signedOut,
        () =>
          new ChittiAppsError({
            reason: "internal",
            message: "GitHub's tool could not sign out. Try again.",
          }),
      ),
      Effect.asVoid,
    ),
  });
});

export const layer = Layer.effect(ConnectedAccounts, make);
