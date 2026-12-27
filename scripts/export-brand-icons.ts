#!/usr/bin/env node
// Draws every app icon from assets/mark.svg. assets/README.md describes the results.
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import sharp from "sharp";

import {
  BRAND_ASSET_PATHS,
  DEVELOPMENT_PUBLIC_ICON_OVERRIDES,
  type WebAssetBrand,
} from "./lib/brand-assets.ts";
import { encodePngIco } from "./lib/png-ico.ts";

const MARK_COLORS = {
  production: "#8fe9ff",
  nightly: "#cdbbff",
  development: "#ffdc6b",
} as const satisfies Record<WebAssetBrand, string>;

const WINDOWS_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256];
const FAVICON_SIZES = [16, 32, 48];

/** At or below this size the mark fills more of the tile, so the eyes stay open. */
const SMALL_ICON_SIZE = 48;

/** The tile, in the 1024 square. macOS draws nothing around a Dock icon, so its margin is ours. */
const TILES = {
  rounded: { inset: 0, radius: 230, shadow: false },
  // iOS and Android cut their own corners.
  square: { inset: 0, radius: 0, shadow: false },
  // Apple's icon grid: an 824 body with 100 clear on each side, holding the shadow.
  macos: { inset: 100, radius: 186, shadow: true },
} as const;

type TileShape = keyof typeof TILES;

export class IconRenderError extends Schema.TaggedError<IconRenderError>()("IconRenderError", {
  size: Schema.Int,
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `Could not draw the ${this.size}x${this.size} icon.`;
  }
}

function iconSvg(mark: string, color: string, shape: TileShape, size: number): string {
  const tile = TILES[shape];
  const body = 1024 - tile.inset * 2;
  const rect = `x="${tile.inset}" y="${tile.inset}" width="${body}" height="${body}" rx="${tile.radius}"`;
  const scale = (body / 1024) * (size <= SMALL_ICON_SIZE ? 1.22 : 1);
  // The middle of the mark, a little low because the antenna is light.
  const place = `translate(512 512) scale(${scale}) translate(-512 -498)`;
  const shadow = tile.shadow
    ? `<rect ${rect} transform="translate(0 12)" opacity="0.32" filter="url(#blur)"/>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="${size}" height="${size}">
<defs>
<linearGradient id="tile" x2="0" y2="1"><stop stop-color="#2b2b2e"/><stop offset="1" stop-color="#0f0f10"/></linearGradient>
<filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
${shadow}<rect ${rect} fill="url(#tile)"/>
<g transform="${place}" color="${color}" fill="${color}">${mark}</g>
</svg>`;
}

const renderIcon = (mark: string, color: string, shape: TileShape, size: number) =>
  Effect.tryPromise({
    try: () =>
      sharp(Buffer.from(iconSvg(mark, color, shape, size)))
        .png({ compressionLevel: 9 })
        .toBuffer(),
    catch: (cause) => new IconRenderError({ size, cause }),
  });

const exportBrandIcons = Effect.fn("exportBrandIcons")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const source = yield* fs.readFileString(path.join(root, "assets/mark.svg"));
  const mark = source.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "");

  const write = Effect.fn("exportBrandIcons.write")(function* (file: string, contents: Buffer) {
    const target = path.join(root, file);
    yield* fs.makeDirectory(path.dirname(target), { recursive: true });
    yield* fs.writeFile(target, contents);
  });

  for (const brand of ["production", "nightly", "development"] as const) {
    const paths = BRAND_ASSET_PATHS[brand];
    const render = (shape: TileShape, size: number) =>
      renderIcon(mark, MARK_COLORS[brand], shape, size);
    const renderIco = (sizes: ReadonlyArray<number>) =>
      Effect.forEach(sizes, (size) =>
        render("rounded", size).pipe(Effect.map((contents) => ({ size, contents }))),
      ).pipe(Effect.map(encodePngIco));

    yield* write(paths.macIconPng, yield* render("macos", 1024));
    yield* write(paths.linuxIconPng, yield* render("rounded", 1024));
    yield* write(paths.windowsIconIco, yield* renderIco(WINDOWS_ICON_SIZES));
    yield* write(paths.web["favicon.ico"], yield* renderIco(FAVICON_SIZES));
    yield* write(paths.web["favicon-16x16.png"], yield* render("rounded", 16));
    yield* write(paths.web["favicon-32x32.png"], yield* render("rounded", 32));
    yield* write(paths.web["apple-touch-icon.png"], yield* render("square", 180));
    yield* write(paths.web["icon-192x192.png"], yield* render("rounded", 192));
    yield* write(paths.web["icon-512x512.png"], yield* render("rounded", 512));
  }

  for (const { sourceRelativePath, targetRelativePath } of DEVELOPMENT_PUBLIC_ICON_OVERRIDES) {
    yield* fs.copyFile(path.join(root, sourceRelativePath), path.join(root, targetRelativePath));
  }
});

if (import.meta.main) {
  exportBrandIcons().pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
}
