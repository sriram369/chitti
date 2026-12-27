export type WebAssetBrand = "development" | "nightly" | "production";

export const WEB_ASSET_CHANNELS = ["latest", "nightly"] as const;

export type WebAssetChannel = (typeof WEB_ASSET_CHANNELS)[number];

export function resolveWebAssetBrandForChannel(channel: WebAssetChannel): WebAssetBrand {
  return channel === "nightly" ? "nightly" : "production";
}

/** Repository paths of one brand's icons. `node scripts/export-brand-icons.ts` writes them. */
const brandAssetPaths = (directory: string) => ({
  macIconPng: `${directory}/icon-macos-1024.png`,
  linuxIconPng: `${directory}/icon-linux-1024.png`,
  windowsIconIco: `${directory}/icon-windows.ico`,
  web: {
    "favicon.ico": `${directory}/web-favicon.ico`,
    "favicon-16x16.png": `${directory}/web-favicon-16x16.png`,
    "favicon-32x32.png": `${directory}/web-favicon-32x32.png`,
    "apple-touch-icon.png": `${directory}/web-apple-touch-icon.png`,
    "icon-192x192.png": `${directory}/web-icon-192x192.png`,
    "icon-512x512.png": `${directory}/web-icon-512x512.png`,
  },
});

export const BRAND_ASSET_PATHS = {
  development: brandAssetPaths("assets/dev"),
  nightly: brandAssetPaths("assets/nightly"),
  production: brandAssetPaths("assets/prod"),
} as const satisfies Record<WebAssetBrand, ReturnType<typeof brandAssetPaths>>;

export interface IconOverride {
  readonly sourceRelativePath: string;
  readonly targetRelativePath: string;
}

export function resolveWebIconOverrides(
  brand: WebAssetBrand,
  targetDirectory: string,
): ReadonlyArray<IconOverride> {
  return Object.entries(BRAND_ASSET_PATHS[brand].web).map(
    ([targetFileName, sourceRelativePath]) => ({
      sourceRelativePath,
      targetRelativePath: `${targetDirectory}/${targetFileName}`,
    }),
  );
}

export const DEVELOPMENT_ICON_OVERRIDES = resolveWebIconOverrides("development", "dist/client");

export const DEVELOPMENT_PUBLIC_ICON_OVERRIDES = resolveWebIconOverrides(
  "development",
  "apps/web/public",
);
