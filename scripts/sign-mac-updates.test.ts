// oxlint-disable effecttsgo/node-builtin-import -- Makes a throwaway key.
import * as NodeCrypto from "node:crypto";

import { assert, it } from "@effect/vitest";
import { isSignedMacUpdate } from "@t3tools/shared/macUpdateSignature";

import { signMacUpdateManifest } from "./sign-mac-updates.ts";

const makeKey = () => {
  const { publicKey, privateKey } = NodeCrypto.generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
};

const manifest = `version: 0.3.1
files:
  - url: Chitti-0.3.1-arm64.zip
    sha512: arm64+hash/==
    size: 10
  - url: Chitti-0.3.1-x64.zip
    sha512: x64+hash/==
    size: 11
releaseDate: '2026-12-28T00:00:00.000Z'
`;

it("signs every file so that only this version of this file passes", () => {
  const { publicKey, privateKey } = makeKey();
  const signed = signMacUpdateManifest(manifest, privateKey, publicKey);
  const signatures = [...signed.matchAll(/^ {4}signature: (.+)$/gmu)].map((match) => match[1]!);
  assert.lengthOf(signatures, 2);

  const file = { version: "0.3.1", fileName: "Chitti-0.3.1-x64.zip", sha512: "x64+hash/==" };
  const passes = (change: Partial<typeof file>, signature = signatures[1]!) =>
    isSignedMacUpdate({ ...file, ...change }, signature, publicKey);
  assert.isTrue(passes({}));
  assert.isFalse(passes({ sha512: "changed" }));
  assert.isFalse(passes({ version: "0.3.2" }));
  assert.isFalse(passes({}, signatures[0]));
  assert.isFalse(passes({}, ""));

  assert.throws(() => signMacUpdateManifest(manifest, makeKey().privateKey, publicKey));
});
