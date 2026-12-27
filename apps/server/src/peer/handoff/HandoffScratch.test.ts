import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Tar from "tar";

import { pack, unpack } from "./HandoffScratch.ts";

/** Packs `sent` as another computer would, with nothing of this app checking what goes in. */
const send = Effect.fn("HandoffScratch.test.send")(function* (
  options: Partial<Parameters<typeof Tar.create>[0]> = {},
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  const sent = path.join(root, "sent");
  const received = path.join(root, "received");
  const file = path.join(root, "scratch.tar");
  yield* fs.makeDirectory(path.join(sent, "notes"), { recursive: true });
  yield* fs.makeDirectory(received);
  yield* fs.writeFileString(path.join(sent, "notes/a.md"), "hello");
  return {
    root,
    sent,
    received,
    file,
    write: Effect.promise(async () => {
      await Tar.create({ portable: true, ...options, cwd: sent, file }, ["./"]);
    }),
  };
});

layer(NodeServices.layer)("HandoffScratch", (it) => {
  it.effect("moves a folder and its files", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { root, sent, received } = yield* send();
      const { bundlePath } = yield* pack(root, sent, root);
      yield* unpack(bundlePath, received);
      expect(yield* fs.readFileString(`${received}/notes/a.md`)).toBe("hello");
    }).pipe(Effect.scoped),
  );

  it.effect("refuses links, and writes nothing through them", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { root, sent, received, file, write } = yield* send();
      yield* fs.symlink("..", `${sent}/a-link`);
      yield* write;
      expect((yield* Effect.flip(unpack(file, received))).message).toMatch(/unpacked safely/);
      expect((yield* fs.readDirectory(root)).toSorted()).toEqual([
        "received",
        "scratch.tar",
        "sent",
      ]);
      expect(yield* fs.readDirectory(received)).not.toContain("a-link");
    }).pipe(Effect.scoped),
  );

  it.effect("refuses a file that would land outside the folder", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { root, received, file, write } = yield* send({
        preservePaths: true,
        onWriteEntry: (entry) => {
          if (entry.path.endsWith("a.md")) entry.path = "../escaped.md";
        },
      });
      yield* write;
      expect(Buffer.from(yield* fs.readFile(file)).includes("../escaped.md")).toBe(true);
      expect((yield* Effect.flip(unpack(file, received))).message).toMatch(/unpacked safely/);
      expect(yield* fs.exists(`${root}/escaped.md`)).toBe(false);
    }).pipe(Effect.scoped),
  );
});
