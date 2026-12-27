import * as NodeAssert from "node:assert/strict";
import * as NodeTest from "node:test";

import { jobsFor } from "./ci-changes.mjs";

const jobs = (...paths) =>
  jobsFor(paths)
    .filter(([, needed]) => needed)
    .map(([job]) => job)
    .join(" ");
const everything = "rust build packages web server";

NodeTest.test("a change runs only the jobs it can break", () => {
  NodeAssert.equal(
    jobs("docs/user/install.md", "README.md", ".github/ISSUE_TEMPLATE/idea.yml"),
    "",
  );
  NodeAssert.equal(jobs("apps/web/src/index.css"), "build packages web");
  NodeAssert.equal(jobs("apps/server/src/bin.ts"), "build packages server");
  NodeAssert.equal(jobs("docs/README.md", "apps/desktop/src/main.ts"), "build packages");
});

NodeTest.test("anything shared or unknown runs every job", () => {
  for (const path of [
    "packages/shared/src/schemaJson.ts",
    "pnpm-lock.yaml",
    "native/libghostty-vt/VERSION",
    "apps/web/package.json",
    ".github/workflows/ci.yml",
    "a-new-folder/file.md",
  ]) {
    NodeAssert.equal(jobs(path), everything, path);
  }
});
