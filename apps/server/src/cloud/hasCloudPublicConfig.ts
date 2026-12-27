import { normalizeSecureRelayUrl } from "@t3tools/shared/relayUrl";

declare const __CHITTI_BUILD_RELAY_URL__: string | undefined;
declare const __CHITTI_BUILD_CLERK_PUBLISHABLE_KEY__: string | undefined;
declare const __CHITTI_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__: string | undefined;

export function readBuildTimeValue(value: string | undefined): string {
  return typeof value === "undefined" ? "" : value.trim();
}

export const buildTimeRelayUrl =
  typeof __CHITTI_BUILD_RELAY_URL__ === "undefined"
    ? ""
    : (normalizeSecureRelayUrl(__CHITTI_BUILD_RELAY_URL__) ?? "");

export const buildTimeClerkPublishableKey = readBuildTimeValue(
  typeof __CHITTI_BUILD_CLERK_PUBLISHABLE_KEY__ === "undefined"
    ? undefined
    : __CHITTI_BUILD_CLERK_PUBLISHABLE_KEY__,
);

export const buildTimeClerkCliOAuthClientId = readBuildTimeValue(
  typeof __CHITTI_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__ === "undefined"
    ? undefined
    : __CHITTI_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__,
);

export const hasCloudPublicConfig = Boolean(
  (normalizeSecureRelayUrl(process.env.CHITTI_RELAY_URL ?? "") ?? buildTimeRelayUrl) &&
  (process.env.CHITTI_CLERK_PUBLISHABLE_KEY?.trim() || buildTimeClerkPublishableKey) &&
  (process.env.CHITTI_CLERK_CLI_OAUTH_CLIENT_ID?.trim() || buildTimeClerkCliOAuthClientId),
);
