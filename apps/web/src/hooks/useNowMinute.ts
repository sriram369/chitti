import { minuteTick } from "@t3tools/client-runtime/clock";
import { useSyncExternalStore } from "react";

/** `YYYY-MM-DDTHH:mm` in UTC, without a zone, so `Date` alone reads it as local time. */
export function useNowMinute(): string {
  return useSyncExternalStore(minuteTick.subscribe, minuteTick.getSnapshot, minuteTick.getSnapshot);
}

/** The current minute as an instant that `Date` reads right in every time zone. */
export function useMinuteTimestamp(): string {
  return `${useNowMinute()}:00.000Z`;
}
