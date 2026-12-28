import type { TimestampFormat } from "@t3tools/contracts/settings";

import { resolveHour12 } from "~/timestampFormat";
import { DAY_MINUTES, type PlacedEvent } from "./calendar.logic";

const DAY_MS = DAY_MINUTES * 60_000;

/** Everything here is formatted from the wall clock read as if it were UTC. */
const format = (locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });

const yearOf = (day: number) => new Date(day * DAY_MS).getUTCFullYear();

export const dayText = (day: number, locale: string, options: Intl.DateTimeFormatOptions) =>
  format(locale, options).format(day * DAY_MS);

const withYear = (days: ReadonlyArray<number>, today: number): Intl.DateTimeFormatOptions =>
  days.some((day) => yearOf(day) !== yearOf(today)) ? { year: "numeric" } : {};

export const daysText = (from: number, to: number, today: number, locale: string) =>
  format(locale, { month: "long", day: "numeric", ...withYear([from, to], today) }).formatRange(
    from * DAY_MS,
    to * DAY_MS,
  );

export function timesText(
  { start, end }: Pick<PlacedEvent, "start" | "end">,
  locale: string,
  timestampFormat: TimestampFormat,
): string {
  return format(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: resolveHour12(timestampFormat),
  }).formatRange(start.at, Math.max(start.at, end.at));
}

/** The day and time in full. An all-day event has only its days. */
export function whenText(
  { event, start, end, firstDay, lastDay }: PlacedEvent,
  today: number,
  locale: string,
  timestampFormat: TimestampFormat,
): string {
  const day: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...withYear([firstDay, lastDay], today),
  };
  if (event.time.allDay) {
    return format(locale, day).formatRange(firstDay * DAY_MS, lastDay * DAY_MS);
  }
  return format(locale, {
    ...day,
    hour: "numeric",
    minute: "2-digit",
    hour12: resolveHour12(timestampFormat),
  }).formatRange(start.at, Math.max(start.at, end.at));
}
