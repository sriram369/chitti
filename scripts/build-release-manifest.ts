#!/usr/bin/env node
// Writes chitti-release.json, which a running Chitti reads before it switches to the release.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";

import { CLI_RELEASE_MANIFEST_FILE } from "@t3tools/shared/cliRelease";
import { fromJsonStringPretty } from "@t3tools/shared/schemaJson";

const encodeManifest = Schema.encodeEffect(
  fromJsonStringPretty(Schema.Struct({ version: Schema.String, databaseMigration: Schema.Int })),
);

/** Highest server migration id, from the `NNN_Name.ts` files the server registers. */
const latestServerMigrationId = Effect.fn("latestServerMigrationId")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* path.fromFileUrl(
    new URL("../apps/server/src/persistence/Migrations/", import.meta.url),
  );
  const ids = (yield* fs.readDirectory(dir)).flatMap((name) => {
    const id = /^(\d+)_\w+\.ts$/.exec(name)?.[1];
    return id === undefined ? [] : [Number(id)];
  });
  return Math.max(0, ...ids);
});

const command = Command.make(
  "build-release-manifest",
  {
    version: Flag.String("version").pipe(Flag.withDescription("The release's exact version.")),
    outputDir: Flag.String("output-dir").pipe(Flag.withDefault("release")),
  },
  Effect.fn("buildReleaseManifest")(function* ({ version, outputDir }) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const manifest = { version, databaseMigration: yield* latestServerMigrationId() };
    yield* fs.makeDirectory(outputDir, { recursive: true });
    yield* fs.writeFileString(
      path.join(outputDir, CLI_RELEASE_MANIFEST_FILE),
      `${yield* encodeManifest(manifest)}\n`,
    );
  }),
).pipe(Command.withDescription("Write the manifest published with each Chitti release."));

if (import.meta.main) {
  Command.run(command, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
