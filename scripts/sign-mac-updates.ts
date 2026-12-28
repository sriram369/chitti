#!/usr/bin/env node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  isSignedMacUpdate,
  MAC_UPDATE_PUBLIC_KEY,
  signMacUpdate,
} from "@t3tools/shared/macUpdateSignature";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Redacted from "effect/Redacted";
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";

import { parseUpdateManifest } from "./lib/update-manifest.ts";

/** Adds Chitti's signature to each file a finished Mac update manifest lists. */
export function signMacUpdateManifest(
  manifest: string,
  privateKeyPem: string,
  publicKey: string = MAC_UPDATE_PUBLIC_KEY,
): string {
  const { version, files } = parseUpdateManifest(manifest, "the Mac update manifest", "macOS");
  return files.reduce((signed, { url, sha512 }) => {
    const file = { version, fileName: url, sha512 };
    const signature = signMacUpdate(file, privateKeyPem);
    // The app would refuse every update signed with another key.
    if (!isSignedMacUpdate(file, signature, publicKey)) {
      throw new Error("This private key does not belong to the public key in the app.");
    }
    const entry = `  - url: ${url}\n    sha512: ${sha512}\n`;
    if (!signed.includes(entry)) throw new Error(`The manifest does not list ${url} as expected.`);
    return signed.replace(entry, () => `${entry}    signature: ${signature}\n`);
  }, manifest);
}

const signMacUpdatesCommand = Command.make(
  "sign-mac-updates",
  { manifestPath: Argument.String("manifest").pipe(Argument.withDescription("latest-mac.yml")) },
  ({ manifestPath }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const privateKey = yield* Config.Redacted("CHITTI_MAC_UPDATE_KEY");
      const manifest = yield* fs.readFileString(manifestPath);
      yield* fs.writeFileString(
        manifestPath,
        signMacUpdateManifest(manifest, Redacted.value(privateKey)),
      );
    }),
).pipe(Command.withDescription("Sign the files of a Mac update, so installed apps accept them."));

if (import.meta.main) {
  Command.run(signMacUpdatesCommand, { version: "0.0.0" }).pipe(
    Effect.provide(NodeServices.layer),
    NodeRuntime.runMain,
  );
}
