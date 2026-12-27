import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { buildT3ProjectFileJsonSchema, T3ProjectFileFromJson } from "./t3ProjectFile.ts";

const decodeJson = Schema.decodeUnknownSync(T3ProjectFileFromJson);

describe("T3ProjectFileFromJson", () => {
  it("decodes lenient JSONC with comments and trailing commas", () => {
    const decoded = decodeJson(`{
      // team scripts
      "iconPath": "assets/logo.svg",
      "scripts": [
        { "name": "Dev", "command": "pnpm dev", "stopOnSettle": true, },
      ],
    }`);

    expect(decoded.iconPath).toBe("assets/logo.svg");
    expect(decoded.scripts?.[0]).toEqual({ name: "Dev", command: "pnpm dev", stopOnSettle: true });
  });
});

// Editors read the published copy, so it must follow the schema. `vp test -u` rewrites it.
describe("buildT3ProjectFileJsonSchema", () => {
  it("matches the copy in assets/schema", async () => {
    await expect(
      `${JSON.stringify(buildT3ProjectFileJsonSchema(), null, 2)}\n`,
    ).toMatchFileSnapshot("../../../assets/schema/chitti.json");
  });
});
