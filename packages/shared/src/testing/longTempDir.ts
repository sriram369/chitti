// oxlint-disable effecttsgo/node-builtin-import -- runs once at test setup, outside any Effect runtime.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";

// Windows runner temp paths use 8.3 names; canonicalize to long names before equality checks.
// oxlint-disable-next-line chitti/no-global-process-runtime -- test bootstrap needs the real host before Effect is loaded.
if (process.platform === "win32") {
  try {
    const longForm = NodeFS.realpathSync.native(NodeOS.tmpdir());
    process.env.TEMP = longForm;
    process.env.TMP = longForm;
  } catch {}
}

// macOS's temp folder is behind a symlink (/var is /private/var), so a path a program resolved
// would not equal the one the test built.
// oxlint-disable-next-line chitti/no-global-process-runtime -- test bootstrap needs the real host before Effect is loaded.
if (process.platform === "darwin") {
  try {
    process.env.TMPDIR = NodeFS.realpathSync(NodeOS.tmpdir());
  } catch {}
}
