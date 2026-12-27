import * as Config from "effect/Config";

/** Where usage data goes, for a build whose maker set up a place to receive it. Chitti sets none. */
export const telemetryHostConfig = Config.NonEmptyString("CHITTI_TELEMETRY_HOST").pipe(
  Config.option,
);
