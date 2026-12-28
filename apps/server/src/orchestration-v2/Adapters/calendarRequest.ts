/**
 * What an agent wants to do in Google Calendar, in the words a person would use: which event, when,
 * who is invited, and what was there before.
 */
import { appChangeRows } from "@t3tools/shared/appChangeRows";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const When = Schema.Struct({
  date: Schema.optionalKey(Schema.String),
  dateTime: Schema.optionalKey(Schema.String),
});
/** The parts of Google's event that a request shows. */
const GoogleEvent = Schema.Struct({
  summary: Schema.optionalKey(Schema.String),
  location: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  start: Schema.optionalKey(When),
  end: Schema.optionalKey(When),
  recurrence: Schema.optionalKey(Schema.Array(Schema.String)),
  recurringEventId: Schema.optionalKey(Schema.String),
  attendees: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        email: Schema.optionalKey(Schema.String),
        displayName: Schema.optionalKey(Schema.String),
        self: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  ),
});
type GoogleEvent = typeof GoogleEvent.Type;
export const decodeGoogleEvent = Schema.decodeUnknownOption(GoogleEvent);

type Input = Readonly<Record<string, unknown>>;
type Line = readonly [label: string, value: string];

export interface CalendarRequestContext {
  /** The event as it is now. Undefined when it could not be read. */
  readonly before?: GoogleEvent | undefined;
  /** The zone Google shows this person's times in. */
  readonly calendarZone?: string | undefined;
  /** The zone of the computer the person sits at. */
  readonly ownZone: string;
  /** In milliseconds, as every time here. */
  readonly now: number;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** A time on the clock, held as if it were UTC so nothing shifts it. */
interface Clock {
  readonly at: number;
  readonly day: boolean;
}

const WALL = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?)?$/;
const DAY_MS = 24 * 60 * 60_000;

const wallClock = (instant: number, timeZone: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return Date.parse(
    `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}:00Z`,
  );
};

/** What an agent wrote. One with an offset names an instant, which is put on the person's clock. */
function clockOf(value: unknown, zone: string): Clock | null {
  const written = text(value);
  const wall = WALL.exec(written);
  const at = wall
    ? Date.parse(`${wall[1]}T${wall[2] ?? "00:00"}Z`)
    : /(?:Z|[+-]\d{2}:?\d{2})$/.test(written)
      ? Date.parse(written)
      : NaN;
  if (Number.isNaN(at)) return null;
  return wall ? { at, day: wall[2] === undefined } : { at: wallClock(at, zone), day: false };
}

/** Google writes the time on the person's own clock and its offset after it. */
const clockOfGoogle = (when: typeof When.Type | undefined): Clock | null =>
  when?.date !== undefined
    ? clockOf(when.date, "UTC")
    : clockOf(when?.dateTime?.replace(/(?:Z|[+-]\d{2}:?\d{2})$/, ""), "UTC");

const zoneName = (timeZone: string) =>
  `${(timeZone.split("/").at(-1) ?? timeZone).replaceAll("_", " ")} time`;

function range(
  start: Clock,
  end: Clock | null,
  allDay: boolean,
  zone: string,
  now: number,
): string {
  // The last day is the one before the end, because the end is not part of it.
  const last = end === null ? null : allDay ? end.at - DAY_MS : end.at;
  const until = last === null || last < start.at ? start.at : last;
  const yearOf = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric" });
  const year = [start.at, until].some((at) => yearOf.format(at) !== yearOf.format(now));
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }),
  });
  const words = format.formatRange(start.at, until).replaceAll(/[\u2009\u202f]/g, " ");
  return `${words}${allDay ? ", all day" : ""}${zone === "" ? "" : ` (${zoneName(zone)})`}`;
}

const DAYS: Readonly<Record<string, string>> = {
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
  SU: "Sunday",
};
const UNITS: Readonly<Record<string, string>> = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year",
};

/** The common repeats in words. Anything else stays as it was written, so nothing is lost. */
function repeats(rules: ReadonlyArray<string>): string {
  const whole = rules.join("; ");
  if (rules.length !== 1) return whole;
  const parts = new Map(
    (rules[0] ?? "")
      .replace(/^RRULE:/i, "")
      .split(";")
      .filter((part) => part !== "")
      .map((part) => {
        const [name = "", value = ""] = part.split("=");
        return [name.toUpperCase(), value.toUpperCase()] as const;
      }),
  );
  const unit = UNITS[parts.get("FREQ") ?? ""];
  const known = new Set(["FREQ", "INTERVAL", "BYDAY", "COUNT", "UNTIL", "WKST"]);
  const days = parts.get("BYDAY")?.split(",") ?? [];
  if (
    unit === undefined ||
    [...parts.keys()].some((name) => !known.has(name)) ||
    days.some((day) => DAYS[day] === undefined) ||
    (days.length > 0 && unit !== "week")
  ) {
    return whole;
  }
  const every = Number(parts.get("INTERVAL") ?? "1");
  const count = parts.get("COUNT");
  const until = /^(\d{4})(\d{2})(\d{2})/.exec(parts.get("UNTIL") ?? "");
  const lastDay =
    until === null
      ? null
      : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "long" }).format(
          Date.parse(`${until[1]}-${until[2]}-${until[3]}T00:00:00Z`),
        );
  return [
    every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`,
    ...(days.length > 0 ? [` on ${days.map((day) => DAYS[day]).join(", ")}`] : []),
    ...(count === undefined ? [] : [`, ${count} times`]),
    ...(lastDay === null ? [] : [`, until ${lastDay}`]),
  ].join("");
}

const emails = (...values: ReadonlyArray<unknown>) =>
  values
    .flatMap((value) => (Array.isArray(value) ? value : []))
    .map((guest: unknown) =>
      typeof guest === "string"
        ? guest
        : typeof guest === "object" && guest !== null
          ? text(Reflect.get(guest, "email"))
          : "",
    )
    .filter((email) => email !== "");

const ANSWERS: Readonly<Record<string, string>> = {
  accepted: "Yes",
  tentative: "Maybe",
  declined: "No",
};

/** Whether other people hear about it, which a person can not take back. */
function toldLine(level: unknown, fallback: "ALL" | "EXTERNAL_ONLY"): Line {
  const told = text(level) === "" ? fallback : text(level);
  return [
    "Emails",
    told === "NONE"
      ? "Nobody is told"
      : told === "EXTERNAL_ONLY"
        ? "Only guests without Google Calendar get an email"
        : "The guests get an email",
  ];
}

const changed = (label: string, before: string, after: unknown): ReadonlyArray<Line> =>
  typeof after !== "string"
    ? []
    : [[label, before === "" || before === after ? after : `${before} → ${after}`]];

/** The fields said in words above. The rest is listed as the agent wrote it, so nothing hides. */
const SAID = new Set([
  "summary",
  "startTime",
  "endTime",
  "allDay",
  "timeZone",
  "location",
  "description",
  "attendees",
  "attendeeEmails",
  "addedAttendees",
  "addedAttendeeEmails",
  "removedAttendeeEmails",
  "recurrenceData",
  "notificationLevel",
  "responseStatus",
  "responseComment",
]);
/** What these would say is what happens without them. */
const isUsual = (name: string, value: unknown) =>
  (name === "calendarId" && value === "primary") ||
  (name === "eventType" && value === "DEFAULT") ||
  (name === "addGoogleMeetUrl" && value === false);

/** Undefined for a tool that is not known here, which is then shown as it was sent. */
export function calendarRequest(
  tool: string,
  input: Input,
  { before, calendarZone, ownZone, now }: CalendarRequestContext,
): { readonly title: string; readonly lines: ReadonlyArray<Line> } | undefined {
  const known = before !== undefined;
  const name = text(known ? before.summary : input["summary"]);
  const named = name === "" ? "an event" : `“${name}”`;
  const usualZone = calendarZone ?? ownZone;
  const written = text(input["timeZone"]);
  const noteFor = (zone: string) => (zone === ownZone ? "" : zone);
  const newZone = noteFor(written === "" ? usualZone : written);

  const oldStart = clockOfGoogle(before?.start);
  const oldEnd = clockOfGoogle(before?.end);
  const oldAllDay = before?.start?.date !== undefined;
  const was =
    oldStart === null ? null : range(oldStart, oldEnd, oldAllDay, noteFor(usualZone), now);

  const start = clockOf(input["startTime"], usualZone);
  const end = clockOf(input["endTime"], usualZone);
  const allDay =
    typeof input["allDay"] === "boolean" ? input["allDay"] : start === null ? oldAllDay : start.day;
  const newWhen = (): string | null => {
    if (start === null && end === null) return null;
    const from = start ?? oldStart;
    if (from === null) return `until ${text(input["endTime"])}`;
    // Google keeps the length when only the start moves.
    const kept =
      start !== null && oldStart !== null && oldEnd !== null && !allDay && !oldAllDay
        ? {
            at: start.at + oldEnd.at - oldStart.at,
            day: false,
          }
        : null;
    return range(from, end ?? kept, allDay, newZone, now);
  };
  /** A time nobody could read is shown as it was written. */
  const unreadable: ReadonlyArray<Line> = (["startTime", "endTime"] as const).flatMap((field) =>
    input[field] !== undefined && clockOf(input[field], usualZone) === null
      ? [[field === "startTime" ? "Starts" : "Ends", String(input[field])] as const]
      : [],
  );
  const rest: ReadonlyArray<Line> = Object.entries(input)
    .filter(
      ([field, value]) =>
        !SAID.has(field) && !isUsual(field, value) && !(field === "eventId" && known),
    )
    .flatMap(([field, value]) =>
      field === "eventId"
        ? [["Event", `Chitti could not look it up (${String(value)})`] as const]
        : field === "calendarId"
          ? [["Calendar", String(value)] as const]
          : field === "addGoogleMeetUrl"
            ? [["Video call", "Adds a Google Meet link"] as const]
            : appChangeRows({ [field]: value }).map((row) => [row.label, row.value] as const),
    );
  const guestsBefore = (before?.attendees ?? [])
    .filter(({ self }) => self !== true)
    .map(({ email, displayName }) => displayName ?? email ?? "")
    .filter((guest) => guest !== "");
  const guests: ReadonlyArray<Line> =
    guestsBefore.length === 0 ? [] : [["Guests", guestsBefore.join(", ")]];
  const which: ReadonlyArray<Line> =
    before?.recurringEventId !== undefined
      ? [["Repeats", "Yes, and only this one is meant"]]
      : (before?.recurrence?.length ?? 0) > 0
        ? [["Repeats", `${repeats(before?.recurrence ?? [])}. All of them are meant`]]
        : [];
  const rules = Array.isArray(input["recurrenceData"]) ? input["recurrenceData"].map(String) : [];
  const repeating: ReadonlyArray<Line> = rules.length === 0 ? [] : [["Repeats", repeats(rules)]];
  const notes = changed("Notes", "", input["description"]);
  const at = newWhen();

  switch (tool) {
    case "create_event": {
      const invited = emails(input["attendees"], input["attendeeEmails"]);
      return {
        title: `Add ${named}`,
        lines: [
          ...(at === null ? [] : [["When", at] as const]),
          ...unreadable,
          ...repeating,
          ...changed("Place", "", input["location"]),
          ...(invited.length === 0
            ? []
            : ([
                ["Invites", invited.join(", ")],
                toldLine(input["notificationLevel"], "ALL"),
              ] as const)),
          ...notes,
          ...rest,
        ],
      };
    }
    case "update_event": {
      const added = emails(input["addedAttendees"], input["addedAttendeeEmails"]);
      const removed = emails(input["removedAttendeeEmails"]);
      const others = Object.keys(input).some(
        (field) =>
          ![
            "eventId",
            "calendarId",
            "startTime",
            "endTime",
            "allDay",
            "timeZone",
            "notificationLevel",
          ].includes(field),
      );
      return {
        title: `${at !== null && !others ? "Move" : "Change"} ${named}`,
        lines: [
          ...(was === null ? [] : [[at === null ? "When" : "Now", was] as const]),
          ...(at === null ? [] : [["New time", at] as const]),
          ...unreadable,
          ...which,
          ...changed("Title", name, input["summary"]),
          ...repeating,
          ...changed("Place", text(before?.location), input["location"]),
          ...guests,
          ...(added.length === 0 ? [] : [["Invites", added.join(", ")] as const]),
          ...(removed.length === 0 ? [] : [["Takes off the list", removed.join(", ")] as const]),
          ...(guests.length + added.length + removed.length === 0
            ? []
            : [toldLine(input["notificationLevel"], "ALL")]),
          ...notes,
          ...rest,
        ],
      };
    }
    case "delete_event":
      return {
        title: `Cancel ${named}`,
        lines: [
          ...(was === null ? [] : [["When", was] as const]),
          ...which,
          ...changed("Place", "", before?.location),
          ...guests,
          ...(guests.length === 0 ? [] : [toldLine(input["notificationLevel"], "ALL")]),
          ...rest,
        ],
      };
    case "respond_to_event": {
      const answer = text(input["responseStatus"]);
      return {
        title: `Answer the invitation to ${named}`,
        lines: [
          ["Answer", ANSWERS[answer] ?? answer],
          ...changed("Message", "", input["responseComment"]),
          ...(was === null ? [] : [["When", was] as const]),
          ...which,
          ...changed("Place", "", before?.location),
          ...guests,
          ...rest,
        ],
      };
    }
    default:
      return undefined;
  }
}

const decodeZone = Schema.decodeUnknownOption(Schema.Struct({ timeZone: Schema.String }));

/** The zone in Google's answer about a calendar. */
export const zoneOf = (answer: unknown): string | undefined =>
  Option.getOrUndefined(decodeZone(answer))?.timeZone;
