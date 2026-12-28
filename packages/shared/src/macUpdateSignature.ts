// oxlint-disable effecttsgo/node-builtin-import -- Ed25519 over a short statement; both callers run in Node.
import * as NodeCrypto from "node:crypto";

/**
 * Chitti's own update key. Apple does not sign the Mac app yet, so this proves that an update came
 * from Chitti's releases. docs/operations/03_release.md says where the private half lives.
 */
export const MAC_UPDATE_PUBLIC_KEY = "MCowBQYDK2VwAyEAzxabYLcpk8KzdLi8tIkTKl9m/hPXUEODIs0tXqfuIIA=";

export interface MacUpdateFile {
  readonly version: string;
  readonly fileName: string;
  /** Base64, as the update manifest lists it. */
  readonly sha512: string;
}

// Naming the version and file keeps an old signed file from being offered as a newer one.
const statement = ({ version, fileName, sha512 }: MacUpdateFile) =>
  Buffer.from(["chitti-mac-update-v1", version, fileName, sha512].join("\n"));

export function signMacUpdate(file: MacUpdateFile, privateKeyPem: string): string {
  return NodeCrypto.sign(null, statement(file), privateKeyPem).toString("base64");
}

export function isSignedMacUpdate(
  file: MacUpdateFile,
  signature: string,
  publicKey: string = MAC_UPDATE_PUBLIC_KEY,
): boolean {
  const key = NodeCrypto.createPublicKey({
    key: Buffer.from(publicKey, "base64"),
    format: "der",
    type: "spki",
  });
  return NodeCrypto.verify(null, statement(file), key, Buffer.from(signature, "base64"));
}
