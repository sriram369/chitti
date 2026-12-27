import {
  ServerNpmReleaseError,
  ServerNpmReleaseInput,
  type ServerNpmRelease,
} from "@t3tools/contracts/server";
import { CLI_RELEASE_MANIFEST_FILE, cliReleaseAssetUrl } from "@t3tools/shared/cliRelease";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";

import { resolveNewestVersion } from "../cli/update.ts";

const MANIFEST_TIMEOUT = Duration.seconds(15);
const decodeInput = Schema.decodeUnknownEffect(ServerNpmReleaseInput);
const decodeManifest = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({ version: Schema.String, databaseMigration: Schema.optionalKey(Schema.Int) }),
  ),
);

/**
 * Finds Chitti's releases on GitHub, the only place it is published. The contract is named after
 * npm, where Chitti publishes.
 */
export class ReleaseLookup extends Context.Service<
  ReleaseLookup,
  {
    readonly get: (
      input: ServerNpmReleaseInput,
    ) => Effect.Effect<ServerNpmRelease | null, ServerNpmReleaseError>;
  }
>()("chitti/cloud/releaseLookup") {}

export const make = Effect.fn("ReleaseLookup.make")(function* () {
  const http = yield* HttpClient.HttpClient;

  /** What a release says about itself, or null when it has no manifest. */
  const readManifest = Effect.fn("ReleaseLookup.readManifest")(function* (version: string) {
    const response = yield* http.get(cliReleaseAssetUrl(version, CLI_RELEASE_MANIFEST_FILE));
    if (response.status === 404) return null;
    if (response.status < 200 || response.status >= 300) {
      return yield* new ServerNpmReleaseError({ reason: "GitHub could not be reached." });
    }
    return yield* decodeManifest(yield* response.text);
  });

  const lookup = Effect.fn("ReleaseLookup.lookup")(
    function* (spec: string) {
      const track = spec === "latest" ? "stable" : spec === "nightly" ? "nightly" : null;
      const version = track === null ? spec : yield* resolveNewestVersion(track);
      const manifest = yield* readManifest(version).pipe(Effect.timeout(MANIFEST_TIMEOUT));
      if (manifest === null) return track === null ? null : { version };
      if (manifest.version !== version) {
        return yield* new ServerNpmReleaseError({
          reason: "The release describes another version.",
        });
      }
      return manifest;
    },
    Effect.provideService(HttpClient.HttpClient, http),
    Effect.tapError((error) => Effect.logInfo("release lookup failed", { tag: error._tag })),
    Effect.mapError((error) =>
      error._tag === "ServerNpmReleaseError"
        ? error
        : new ServerNpmReleaseError({
            reason:
              error._tag === "CliUpdateError"
                ? error.message
                : "GitHub returned an unexpected answer.",
          }),
    ),
  );
  const cache = yield* Cache.makeWith(lookup, {
    capacity: 32,
    timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.minutes(1) : Duration.zero),
  });

  return ReleaseLookup.of({
    get: Effect.fn("ReleaseLookup.get")(function* (input) {
      const { spec } = yield* decodeInput(input).pipe(
        Effect.mapError(
          // oxlint-disable-next-line chitti/require-error-cause -- RPC wire error with no cause field; the reason already names the invalid input
          () => new ServerNpmReleaseError({ reason: "Invalid release version or track." }),
        ),
      );
      return yield* Cache.get(cache, spec);
    }),
  });
});

export const layer = Layer.effect(ReleaseLookup, make());
