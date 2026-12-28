// oxlint-disable effecttsgo/node-builtin-import -- Runs the shipped shell script on real files.
import * as NodeChildProcess from "node:child_process";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { macAppReplacementPaths } from "./MacAppReplacement.ts";
import replaceScript from "./replaceMacApp.sh?raw";

// Stands in for macOS's `open`: the new app rewrites the data, then starts or closes.
const OPEN = `#!/bin/sh
[ "$1" != -W ] || shift
echo "$(cat "$1/version")" >> "$TEST_DIR/opened"
[ "$(cat "$1/version")" = new ] || exit 0
echo new > "$TEST_DIR/data/chitti.sqlite"
echo new > "$TEST_DIR/data/chitti.sqlite-wal"
[ "$NEW_APP_STARTS" != yes ] || mv "$TEST_DIR/runtime/desktop-update-trial" "$TEST_DIR/kept"
`;

const replaceApp = Effect.fnUntraced(function* (newAppStarts: boolean) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: "chitti-replace-app-" });
  const at = (...parts: Array<string>) => path.join(dir, ...parts);
  const paths = macAppReplacementPaths({
    path,
    resourcesPath: at("My Apps", "Chitti.app", "Contents", "Resources"),
    stateDir: at("data"),
    baseDir: dir,
  });
  for (const folder of [paths.app, paths.next, paths.data, at("runtime"), at("bin")]) {
    yield* fs.makeDirectory(folder, { recursive: true });
  }
  yield* fs.writeFileString(path.join(paths.app, "version"), "old");
  yield* fs.writeFileString(path.join(paths.next, "version"), "new");
  yield* fs.writeFileString(at("data", "chitti.sqlite"), "old\n");
  yield* fs.writeFileString(at("bin", "open"), OPEN);
  yield* fs.chmod(at("bin", "open"), 0o755);

  const env = yield* HostProcess.Environment;
  const quitApp = NodeChildProcess.spawnSync("true");
  yield* Effect.callback<void>((resume) => {
    NodeChildProcess.spawn(
      "/bin/sh",
      [
        "-c",
        replaceScript,
        "chitti-update",
        String(quitApp.pid),
        paths.app,
        paths.next,
        paths.previous,
        paths.data,
        paths.keptData,
        paths.trial,
      ],
      {
        env: {
          ...env,
          PATH: `${at("bin")}:${env["PATH"]}`,
          TEST_DIR: dir,
          NEW_APP_STARTS: newAppStarts ? "yes" : "no",
        },
      },
    ).once("exit", () => resume(Effect.void));
  });
  return {
    app: yield* fs.readFileString(path.join(paths.app, "version")),
    data: yield* fs.readFileString(at("data", "chitti.sqlite")),
    hasNewWal: yield* fs.exists(at("data", "chitti.sqlite-wal")),
    opened: (yield* fs.readFileString(at("opened")))
      .trim()
      .split("\n")
      .map((line) => line.trim()),
  };
});

describe("replaceMacApp.sh", () => {
  it.live("puts the new app in place, or brings the old app and its data back", () =>
    Effect.gen(function* () {
      const [started, closed] = yield* Effect.all([replaceApp(true), replaceApp(false)], {
        concurrency: "unbounded",
      });
      assert.deepEqual(started, { app: "new", data: "new\n", hasNewWal: true, opened: ["new"] });
      assert.deepEqual(closed, {
        app: "old",
        data: "old\n",
        hasNewWal: false,
        opened: ["new", "old"],
      });
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
