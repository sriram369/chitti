// oxlint-disable-next-line effecttsgo/node-builtin-import -- Only Electron's unpatched fs can remove an app.
import * as NodeFS from "node:fs";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";

// replaceMacApp.sh passes these to the app it opens.
const TRIAL_ARGUMENT = "--update-trial";
const UNDONE_ARGUMENT = "--update-undone";

export interface MacAppReplacementPaths {
  readonly app: string;
  readonly next: string;
  readonly unpacked: string;
  readonly previous: string;
  readonly data: string;
  readonly keptData: string;
  readonly trial: string;
}

/** Beside the app, so every swap is a rename. Without ".app", macOS does not list the copies. */
export function macAppReplacementPaths({
  path,
  resourcesPath,
  stateDir,
  baseDir,
}: Pick<
  DesktopEnvironment.DesktopEnvironment["Service"],
  "path" | "resourcesPath" | "stateDir" | "baseDir"
>): MacAppReplacementPaths {
  const app = path.resolve(resourcesPath, "../..");
  const beside = (name: string) =>
    path.join(path.dirname(app), `.${path.basename(app, ".app")}-${name}`);
  return {
    app,
    next: beside("next"),
    unpacked: beside("next-files"),
    previous: beside("previous"),
    data: stateDir,
    keptData: path.join(stateDir, "before-update"),
    trial: path.join(baseDir, "runtime", "desktop-update-trial"),
  };
}

/** False when macOS runs the app from a disk image or a hidden copy, or its folder is locked. */
export const canReplaceMacApp = Effect.fn("desktop.updates.canReplaceMacApp")(function* (
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
) {
  const { app } = macAppReplacementPaths(environment);
  if (!app.endsWith(".app") || app.includes("/AppTranslocation/")) return false;
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.access(app, { writable: true }).pipe(
    Effect.andThen(fileSystem.access(environment.path.dirname(app), { writable: true })),
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  );
});

/** Whether the last update put this version back because the new one did not start. */
export const wasUpdateUndone = () => process.argv.includes(UNDONE_ARGUMENT);

/** Whether replaceMacApp.sh brings the old version back once this one, which cannot start, quits. */
export const canUndoUpdate = Effect.gen(function* () {
  if (!process.argv.includes(TRIAL_ARGUMENT)) return false;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .exists(macAppReplacementPaths(environment).trial)
    .pipe(Effect.orElseSucceed(() => false));
});

/** The downloaded file lacks Chitti's signature. */
export class UntrustedUpdateError extends Schema.TaggedError<UntrustedUpdateError>()(
  "UntrustedUpdateError",
  {},
) {
  override get message(): string {
    return "The downloaded file is not a genuine Chitti update.";
  }
}

class UpdateLeftoverError extends Schema.TaggedError<UpdateLeftoverError>()("UpdateLeftoverError", {
  path: Schema.String,
  cause: Schema.Defect(),
}) {}

/** Electron's `node:fs` takes `app.asar` for a folder and leaves it behind. */
export function removeAppFiles(path: string): Promise<void> {
  const originalFs = process.getBuiltinModule("original-fs") as typeof NodeFS | undefined;
  return (originalFs ?? NodeFS).promises.rm(path, { recursive: true, force: true });
}

/** An app has started, so replaceMacApp.sh can stop waiting and nothing it kept is needed. */
export const removeUpdateLeftovers = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  if (environment.platform !== "darwin" || !environment.isPackaged) return;
  const { trial, next, unpacked, previous, keptData } = macAppReplacementPaths(environment);
  // The trial file goes first: without it nothing brings back a version that is half removed.
  yield* Effect.forEach(
    [trial, previous, next, unpacked, keptData],
    (path) =>
      Effect.tryPromise({
        try: () => removeAppFiles(path),
        catch: (cause) => new UpdateLeftoverError({ path, cause }),
      }),
    { discard: true },
  );
}).pipe(
  Effect.catch((error) =>
    Effect.logWarning("could not remove what the update left", {
      errorTag: error._tag,
      path: error.path,
    }),
  ),
  Effect.withSpan("desktop.updates.removeUpdateLeftovers"),
);
