// oxlint-disable effecttsgo/node-builtin-import -- Replaces methods electron-updater calls as plain promises.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeStreamPromises from "node:stream/promises";
import * as NodeUtil from "node:util";

import { isSignedMacUpdate } from "@t3tools/shared/macUpdateSignature";
import * as Electron from "electron";
import type { MacUpdater, UpdateDownloadedEvent } from "electron-updater";

import type { MacAppReplacementPaths } from "../updates/MacAppReplacement.ts";
import replaceScript from "../updates/replaceMacApp.sh?raw";

const execFile = NodeUtil.promisify(NodeChildProcess.execFile);

interface DownloadedZip {
  readonly path: string;
  readonly version: string;
  readonly fileName: string;
  readonly signature: string;
}

interface MacUpdaterInternals {
  updateDownloaded: (
    file: { readonly info: { readonly url: string; readonly signature?: unknown } },
    event: UpdateDownloadedEvent,
  ) => Promise<Array<string>>;
  dispatchUpdateDownloaded: (event: UpdateDownloadedEvent) => void;
}

async function assertSigned({ path, signature, ...file }: DownloadedZip): Promise<void> {
  const hash = NodeCrypto.createHash("sha512");
  await NodeStreamPromises.pipeline(NodeFS.createReadStream(path), hash);
  if (!isSignedMacUpdate({ ...file, sha512: hash.digest("base64") }, signature)) {
    throw new Error("The downloaded file is not a genuine Chitti update, so it was not used.");
  }
}

async function readInfo(app: string, key: string): Promise<string> {
  const plist = NodePath.join(app, "Contents", "Info.plist");
  const { stdout } = await execFile("/usr/bin/plutil", ["-extract", key, "raw", plist]);
  return stdout.trim();
}

/**
 * Squirrel replaces an app only with one Apple's certificate signs. For a build without one, this
 * checks Chitti's own signature, unpacks the app beside the running one and swaps them after quit.
 */
export function replaceSquirrel(updater: MacUpdater, paths: MacAppReplacementPaths) {
  const internals = updater as unknown as MacUpdaterInternals;
  let downloaded: DownloadedZip | undefined;

  internals.updateDownloaded = async function ({ info }, event) {
    const zip = {
      path: event.downloadedFile,
      version: event.version,
      fileName: info.url,
      signature: typeof info.signature === "string" ? info.signature : "",
    };
    await assertSigned(zip);
    downloaded = zip;
    this.dispatchUpdateDownloaded(event);
    return [];
  };

  const unpack = async () => {
    if (downloaded === undefined) throw new Error("There is no downloaded update.");
    const { next } = paths;
    const unpacked = `${next}-files`;
    const remove = (path: string) => NodeFS.promises.rm(path, { recursive: true, force: true });
    await assertSigned(downloaded);
    // An update still on trial ends here, so its script cannot bring back an older version.
    for (const path of [paths.trial, paths.previous, paths.keptData, next, unpacked]) {
      await remove(path);
    }
    try {
      await execFile("/usr/bin/ditto", ["-xk", downloaded.path, unpacked]);
      const app = NodePath.join(unpacked, "Chitti.app");
      await execFile("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);
      const id = "CFBundleIdentifier";
      if (
        (await readInfo(app, id)) !== (await readInfo(paths.app, id)) ||
        (await readInfo(app, "CFBundleShortVersionString")) !== downloaded.version
      ) {
        throw new Error("The downloaded file holds a different app or version.");
      }
      await NodeFS.promises.rename(app, next);
    } finally {
      await remove(unpacked);
    }
  };

  const quitAndReplace = () => {
    // `open` starts an app with a fresh environment, and these say where its data is.
    const kept = ["HOME", "CHITTI_HOME"].flatMap((name) => {
      const value = process.env[name];
      return value ? ["--env", `${name}=${value}`] : [];
    });
    const helper = NodeChildProcess.spawn(
      "/bin/sh",
      [
        "-c",
        replaceScript,
        "chitti-update",
        String(process.pid),
        paths.app,
        paths.next,
        paths.previous,
        paths.data,
        paths.keptData,
        paths.trial,
        ...kept,
      ],
      { cwd: "/", detached: true, stdio: "ignore" },
    );
    const fail = (cause: Error) => updater.emit("error", cause);
    helper.once("error", fail);
    // It normally ends long after this app. Ending first means it gave up waiting for the quit.
    helper.once("exit", () => fail(new Error("Chitti did not close, so the update was not used.")));
    helper.unref();
    Electron.app.quit();
  };

  return { unpack, quitAndReplace };
}
