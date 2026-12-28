/** Google Calendar's own answers, as the calendar in Chitti shows them. */
import type {
  ChittiCalendarAnswer,
  ChittiCalendarEvent,
  ChittiCalendarTime,
} from "@t3tools/contracts/chittiCalendar";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const NOTES_LENGTH = 4_000;
/** Google's own limit for people invited one by one. */
const GUESTS = 200;

const Text = Schema.optionalKey(Schema.NullOr(Schema.String));
const When = Schema.optionalKey(Schema.Struct({ date: Text, dateTime: Text }));

const GoogleGuest = Schema.Struct({
  email: Text,
  displayName: Text,
  self: Schema.optionalKey(Schema.Boolean),
  organizer: Schema.optionalKey(Schema.Boolean),
  responseStatus: Text,
});

const GoogleEvent = Schema.Struct({
  id: Schema.String,
  status: Text,
  summary: Text,
  location: Text,
  description: Text,
  htmlLink: Text,
  recurringEventId: Text,
  start: When,
  end: When,
  attendees: Schema.optionalKey(Schema.Array(GoogleGuest)),
  conferenceData: Schema.optionalKey(
    Schema.Struct({ videoEntryPoint: Schema.optionalKey(Schema.Struct({ uri: Text })) }),
  ),
});

export const GoogleCalendarList = Schema.Struct({
  calendars: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String, summary: Text }))),
  nextPageToken: Text,
});

export const GoogleEventPage = Schema.Struct({
  accessRole: Text,
  /** One that cannot be read here must not hide the others. */
  events: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  nextPageToken: Text,
});

const decodeEvent = Schema.decodeUnknownOption(GoogleEvent);
const Answered = Schema.Struct({ id: Schema.String, summary: Text });
const decodeAnswered = Schema.decodeUnknownOption(Answered);
const decodeAnsweredText = Schema.decodeUnknownOption(Schema.fromJsonString(Answered));
const decodeTextPart = Schema.decodeUnknownOption(
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String }),
);
const decodeOutput = Schema.decodeUnknownOption(
  Schema.Struct({
    content: Schema.optionalKey(Schema.Unknown),
    structuredContent: Schema.optionalKey(Schema.Unknown),
  }),
);

const ANSWERS: Readonly<Record<string, ChittiCalendarAnswer>> = {
  needsAction: "waiting",
  accepted: "yes",
  tentative: "maybe",
  declined: "no",
};

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Notes can be written with formatting, which arrives as HTML. */
export const plainNotes = (notes: string) =>
  (/<[a-z/][^>]*>/i.test(notes)
    ? notes
        .replaceAll(/\s*<br\s*\/?>\s*|\s*<\/(?:p|div|ul|ol|h\d)>\s*/gi, "\n")
        .replaceAll(/<[uo]l[^>]*>/gi, "")
        .replaceAll(/\s*<li[^>]*>\s*/gi, "\n- ")
        .replaceAll(/<\/?[a-z][^>]*>/gi, "")
    : notes
  )
    .replaceAll(/&(?:#(\d{1,7})|([a-z]+));/gi, (whole, code?: string, name?: string) =>
      code === undefined
        ? (ENTITIES[(name ?? "").toLowerCase()] ?? whole)
        : Number(code) <= 0x10ffff
          ? String.fromCodePoint(Number(code))
          : whole,
    )
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, NOTES_LENGTH);

/** Only an ordinary web address, because the person can press it. */
const webLink = (value: string | null | undefined) =>
  value !== null && value !== undefined && /^https?:\/\//i.test(value) ? value : null;

function timeOf(event: typeof GoogleEvent.Type): ChittiCalendarTime | null {
  const { start, end } = event;
  if (typeof start?.date === "string") {
    return { allDay: true, start: start.date, end: end?.date ?? start.date };
  }
  const from = start?.dateTime ?? "";
  if (Number.isNaN(Date.parse(from))) return null;
  const to = end?.dateTime ?? "";
  return { allDay: false, start: from, end: Number.isNaN(Date.parse(to)) ? from : to };
}

/** Null for one that was cancelled or has no time. */
export function readGoogleEvent(value: unknown, calendarId: string): ChittiCalendarEvent | null {
  const event = Option.getOrUndefined(decodeEvent(value));
  if (event === undefined || event.status === "cancelled") return null;
  const time = timeOf(event);
  if (time === null) return null;
  const guests = event.attendees ?? [];
  const own = guests.find(({ self }) => self === true);
  return {
    id: event.id,
    seriesId: event.recurringEventId ?? null,
    calendarId,
    title: event.summary?.trim() ?? "",
    time,
    location: event.location?.trim() ?? "",
    notes: plainNotes(event.description ?? ""),
    link: webLink(event.htmlLink),
    callLink: webLink(event.conferenceData?.videoEntryPoint?.uri),
    // The one who made it is not asked whether they come.
    answer:
      own === undefined || own.organizer === true
        ? null
        : (ANSWERS[own.responseStatus ?? ""] ?? "waiting"),
    guests: guests.slice(0, GUESTS).map((guest) => ({
      name: guest.displayName?.trim() || (guest.email ?? ""),
      answer: ANSWERS[guest.responseStatus ?? ""] ?? "waiting",
      organizer: guest.organizer === true,
      self: guest.self === true,
    })),
  };
}

const CHANGES = {
  create_event: "added",
  update_event: "changed",
  delete_event: "cancelled",
  respond_to_event: "answered",
} as const;

/** What a finished tool call of an agent did to the calendar, or null for any other tool. */
export function calendarChangeKind(toolName: string | null) {
  const tool = /^mcp__claude_ai_Google_Calendar__(.+)$/.exec(toolName ?? "")?.[1];
  return tool !== undefined && Object.hasOwn(CHANGES, tool)
    ? CHANGES[tool as keyof typeof CHANGES]
    : null;
}

const textOf = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .flatMap((part: unknown) => Option.toArray(decodeTextPart(part)))
        .map((part) => part.text)
        .join("")
    : typeof content === "string"
      ? content
      : "";

/** The event a tool call answered with, in any of the forms Claude passes an answer on. */
export function answeredEvent(output: unknown): { id: string; title: string } | null {
  const whole = Array.isArray(output) ? undefined : Option.getOrUndefined(decodeOutput(output));
  const event = Option.getOrUndefined(
    Option.orElse(decodeAnswered(whole?.structuredContent), () =>
      decodeAnsweredText(textOf(whole?.content ?? output)),
    ),
  );
  return event === undefined ? null : { id: event.id, title: event.summary?.trim() ?? "" };
}
