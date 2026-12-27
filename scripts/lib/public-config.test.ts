// oxlint-disable effecttsgo/node-builtin-import -- Tests exercise root env file precedence directly.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { loadRepoEnv } from "./public-config.ts";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
});

describe("loadRepoEnv", () => {
  it("applies process, root local, and root precedence in that order", () => {
    const repoRoot = makeTemporaryDirectory();
    NodeFS.writeFileSync(
      NodePath.join(repoRoot, ".env"),
      "CHITTI_CLERK_PUBLISHABLE_KEY=pk_root\nCHITTI_CLERK_JWT_TEMPLATE=template_root\nCHITTI_CLERK_CLI_OAUTH_CLIENT_ID=oauth_root\nCHITTI_RELAY_URL=https://root.example.test\n",
    );
    NodeFS.writeFileSync(
      NodePath.join(repoRoot, ".env.local"),
      "CHITTI_CLERK_PUBLISHABLE_KEY=pk_local\nCHITTI_CLERK_JWT_TEMPLATE=template_local\nCHITTI_CLERK_CLI_OAUTH_CLIENT_ID=oauth_local\nCHITTI_RELAY_URL=https://local.example.test\n",
    );

    expect(loadRepoEnv({ baseEnv: {}, repoRoot }).CHITTI_RELAY_URL).toBe(
      "https://local.example.test",
    );
    expect(
      loadRepoEnv({
        baseEnv: {
          CHITTI_CLERK_PUBLISHABLE_KEY: "pk_ci",
          CHITTI_CLERK_JWT_TEMPLATE: "template_ci",
          CHITTI_CLERK_CLI_OAUTH_CLIENT_ID: "oauth_ci",
          CHITTI_RELAY_URL: "https://ci.example.test",
        },
        repoRoot,
      }),
    ).toMatchObject({
      CHITTI_CLERK_PUBLISHABLE_KEY: "pk_ci",
      CHITTI_CLERK_CLI_OAUTH_CLIENT_ID: "oauth_ci",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_ci",
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_ci",
      CHITTI_CLERK_JWT_TEMPLATE: "template_ci",
      VITE_CLERK_JWT_TEMPLATE: "template_ci",
      EXPO_PUBLIC_CLERK_JWT_TEMPLATE: "template_ci",
      CHITTI_RELAY_URL: "https://ci.example.test",
      VITE_CHITTI_RELAY_URL: "https://ci.example.test",
    });
  });
});

function makeTemporaryDirectory() {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "chitti-public-config-"));
  temporaryDirectories.push(directory);
  return directory;
}
