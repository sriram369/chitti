import * as Schema from "effect/Schema";

import { ChittiAgentId } from "./baseSchemas.ts";

/** The person's calendar, read for them to look at. Agents change it, and only when allowed. */
export const ChittiCalendarInput = Schema.Struct({
  /** Instants. Everything that touches the time between them is included. */
  from: Schema.String,
  to: Schema.String,
});
export type ChittiCalendarInput = typeof ChittiCalendarInput.Type;

export const ChittiCalendarInfo = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  /** The person can change it, unlike a calendar they only follow. */
  own: Schema.Boolean,
});
export type ChittiCalendarInfo = typeof ChittiCalendarInfo.Type;

/** A guest's answer to an invitation. */
export const ChittiCalendarAnswer = Schema.Literals(["waiting", "yes", "maybe", "no"]);
export type ChittiCalendarAnswer = typeof ChittiCalendarAnswer.Type;

export const ChittiCalendarGuest = Schema.Struct({
  name: Schema.String,
  answer: ChittiCalendarAnswer,
  organizer: Schema.Boolean,
  /** The person whose calendar it is. */
  self: Schema.Boolean,
});
export type ChittiCalendarGuest = typeof ChittiCalendarGuest.Type;

/** Days as `2026-12-31`, which are the same everywhere, or instants. The end is not part of it. */
export const ChittiCalendarTime = Schema.Struct({
  allDay: Schema.Boolean,
  start: Schema.String,
  end: Schema.String,
});
export type ChittiCalendarTime = typeof ChittiCalendarTime.Type;

export const ChittiCalendarEvent = Schema.Struct({
  id: Schema.String,
  /** The repeating event it is one of. */
  seriesId: Schema.NullOr(Schema.String),
  calendarId: Schema.String,
  /** Empty when it has none, or when only the time is shared. */
  title: Schema.String,
  time: ChittiCalendarTime,
  location: Schema.String,
  notes: Schema.String,
  /** Opens it in Google Calendar. */
  link: Schema.NullOr(Schema.String),
  /** Joins the video call. */
  callLink: Schema.NullOr(Schema.String),
  /** The person's own answer, when someone invited them. */
  answer: Schema.NullOr(ChittiCalendarAnswer),
  guests: Schema.Array(ChittiCalendarGuest),
});
export type ChittiCalendarEvent = typeof ChittiCalendarEvent.Type;

export const ChittiCalendarResult = Schema.Union([
  Schema.Struct({
    status: Schema.Literal("ready"),
    calendars: Schema.Array(ChittiCalendarInfo),
    events: Schema.Array(ChittiCalendarEvent),
    /** Names of the calendars that could not be read this time. */
    unread: Schema.Array(Schema.String),
  }),
  Schema.Struct({
    /** `old_claude` is a Claude Code that cannot read an app without asking the model. */
    status: Schema.Literals(["no_claude", "not_connected", "old_claude"]),
  }),
]);
export type ChittiCalendarResult = typeof ChittiCalendarResult.Type;

/** Something an agent did in the calendar after the person allowed it. */
export const ChittiCalendarChange = Schema.Struct({
  id: Schema.String,
  eventId: Schema.String,
  /** Null when it came from a chat that is no agent's. */
  agentId: Schema.NullOr(ChittiAgentId),
  kind: Schema.Literals(["added", "changed", "cancelled", "answered"]),
  /** Empty when Google did not say. */
  title: Schema.String,
  at: Schema.Int,
});
export type ChittiCalendarChange = typeof ChittiCalendarChange.Type;

/** Newest first. */
export const ChittiCalendarChangeList = Schema.Struct({
  changes: Schema.Array(ChittiCalendarChange),
});
export type ChittiCalendarChangeList = typeof ChittiCalendarChangeList.Type;
