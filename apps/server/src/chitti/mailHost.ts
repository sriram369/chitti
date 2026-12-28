import * as NodeDnsPromises from "node:dns/promises";

import type { ChittiMailHost } from "@t3tools/contracts/chittiMail";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

const LOOKUP_TIMEOUT = Duration.seconds(5);

/** The mail servers a domain names. Tests replace it. */
export const ResolveMx = Context.Reference<(domain: string) => Promise<ReadonlyArray<string>>>(
  "chitti/chitti/mailHost/ResolveMx",
  {
    defaultValue: () => async (domain) =>
      (await NodeDnsPromises.resolveMx(domain))
        .toSorted((one, other) => one.priority - other.priority)
        .map(({ exchange }) => exchange),
  },
);

/** Domains that people have addresses at. Yahoo has one for nearly every country. */
const DOMAINS: ReadonlyArray<readonly [ChittiMailHost, RegExp]> = [
  ["google", /^(gmail|googlemail)\.com$/],
  ["icloud", /^(icloud|me|mac)\.com$/],
  ["yahoo", /^(yahoo\.(com?\.)?[a-z]{2,3}|ymail\.com|rocketmail\.com)$/],
  ["fastmail", /^fastmail\.(com|fm)$/],
  ["microsoft", /^(outlook|hotmail|live|msn)\.(com?\.)?[a-z]{2,3}$/],
];

/** The names of the servers that take in the mail of other domains, at each provider. */
const SERVERS: ReadonlyArray<readonly [ChittiMailHost, RegExp]> = [
  ["google", /(^|\.)(google|googlemail)\.com$/],
  ["icloud", /(^|\.)icloud\.com$/],
  ["fastmail", /(^|\.)messagingengine\.com$/],
  ["microsoft", /(^|\.)outlook\.com$/],
];

const matching = (
  table: ReadonlyArray<readonly [ChittiMailHost, RegExp]>,
  name: string,
): ChittiMailHost | null => table.find(([, pattern]) => pattern.test(name))?.[0] ?? null;

/** Who runs the mail of this address, or null when that is unclear and the person has to say. */
export const findMailHost = Effect.fn("mailHost.find")(function* (email: string) {
  const domain = email.trim().toLowerCase().split("@").at(-1) ?? "";
  const known = matching(DOMAINS, domain);
  if (known !== null || !/^[^\s@]+\.[^\s@]+$/.test(domain)) return known;
  const resolveMx = yield* ResolveMx;
  const servers = yield* Effect.tryPromise({
    try: () => resolveMx(domain),
    // Offline, or a domain without mail. Either way the person is asked instead.
    catch: () => "unknown" as const,
  }).pipe(
    Effect.timeout(LOOKUP_TIMEOUT),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  );
  const first = servers[0];
  return first === undefined ? null : matching(SERVERS, first.toLowerCase().replace(/\.$/, ""));
});
