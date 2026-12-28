import * as Option from "effect/Option";
import { describe, expect, it } from "vite-plus/test";

import { calendarRequest, decodeGoogleEvent } from "./calendarRequest.ts";

const NEW_YORK = "America/New_York";
const here = {
  ownZone: NEW_YORK,
  calendarZone: NEW_YORK,
  now: Date.parse("2026-12-28T12:00:00-05:00"),
};
const dentist = Option.getOrThrow(
  decodeGoogleEvent({
    summary: "Dentist",
    location: "Pine Street",
    start: { dateTime: "2026-12-29T14:00:00-05:00" },
    end: { dateTime: "2026-12-29T15:00:00-05:00" },
    attendees: [{ email: "me@example.com", self: true }, { displayName: "Jo" }],
  }),
);
const said = (...args: Parameters<typeof calendarRequest>) => {
  const request = calendarRequest(...args);
  return [request?.title, ...(request?.lines ?? []).map((line) => line.join(": "))];
};

describe("calendarRequest", () => {
  it("says what is added, when, how often and who hears of it", () => {
    expect(
      said(
        "create_event",
        {
          summary: "Planning",
          startTime: "2027-01-04T11:00:00",
          endTime: "2027-01-04T12:00:00",
          recurrenceData: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
          attendees: [{ email: "jo@example.com" }],
          colorId: "4",
        },
        here,
      ),
    ).toEqual([
      "Add “Planning”",
      "When: Monday, January 4, 2027, 11:00 AM – 12:00 PM",
      "Repeats: Every week on Monday",
      "Invites: jo@example.com",
      "Emails: The guests get an email",
      "Color id: 4",
    ]);
  });

  it("shows the old and the new time of a move, and keeps its length", () => {
    expect(
      said(
        "update_event",
        { eventId: "x", startTime: "2026-12-31T15:00:00Z" },
        {
          ...here,
          before: dentist,
        },
      ),
    ).toEqual([
      "Move “Dentist”",
      "Now: Tuesday, December 29, 2:00 – 3:00 PM",
      "New time: Thursday, December 31, 10:00 – 11:00 AM",
      "Guests: Jo",
      "Emails: The guests get an email",
    ]);
  });

  it("shows a time on the clock it is labelled with", () => {
    const written = { summary: "Call", startTime: "2026-12-30T09:00:00-08:00" };
    expect(said("create_event", { ...written, timeZone: "America/Los_Angeles" }, here)[1]).toBe(
      "When: Wednesday, December 30 at 9:00 AM (Los Angeles time)",
    );
    expect(said("create_event", { ...written, timeZone: "Nowhere" }, here)).toEqual([
      "Add “Call”",
      "When: Wednesday, December 30 at 12:00 PM",
      "Time zone: Nowhere",
    ]);
  });

  it("names the event it cancels, and says so when it could not be looked up", () => {
    expect(said("delete_event", { eventId: "x" }, { ...here, before: dentist })[0]).toBe(
      "Cancel “Dentist”",
    );
    expect(said("delete_event", { eventId: "x" }, here)).toEqual([
      "Cancel an event",
      "Event: Chitti could not look it up (x)",
    ]);
  });

  it("says whether one of a repeating event is meant or all of them", () => {
    const planning = (more: object) =>
      Option.getOrThrow(
        decodeGoogleEvent({
          summary: "Planning",
          start: { dateTime: "2026-12-28T11:00:00-05:00" },
          end: { dateTime: "2026-12-28T12:00:00-05:00" },
          ...more,
        }),
      );
    const all = {
      ...here,
      before: planning({ recurrence: ["EXDATE:20270104T160000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO"] }),
    };
    expect(
      said(
        "delete_event",
        { eventId: "p_1" },
        { ...here, before: planning({ recurringEventId: "p" }) },
      ),
    ).toEqual([
      "Cancel “Planning”",
      "When: Monday, December 28, 11:00 AM – 12:00 PM",
      "Repeats: Yes, but only this one is cancelled",
    ]);
    expect(said("delete_event", { eventId: "p" }, all)).toEqual([
      "Cancel every “Planning”",
      "When: Monday, December 28, 11:00 AM – 12:00 PM, the first one",
      "Repeats: Every week on Monday, except 1 day. All of them are cancelled, past ones too",
    ]);
    // The tool has no way to change the rule, so the day it moves to is not the day it repeats on.
    expect(said("update_event", { eventId: "p", startTime: "2026-12-29T11:00:00" }, all)).toEqual([
      "Move every “Planning”",
      "Now: Monday, December 28, 11:00 AM – 12:00 PM, the first one",
      "New time: Tuesday, December 29, 11:00 AM – 12:00 PM, the first one",
      "Repeats: Every week on Monday, except 1 day. All of them change, past ones too",
      "Still repeats on: Monday. An agent can not change that",
    ]);
  });

  it("names the zone when the calendar runs on another clock than this computer", () => {
    expect(
      said(
        "create_event",
        { summary: "Call", startTime: "2026-12-30T09:00:00", endTime: "2026-12-30T10:00:00" },
        { ...here, calendarZone: "Europe/Berlin" },
      )[1],
    ).toBe("When: Wednesday, December 30, 9:00 – 10:00 AM (Berlin time)");
  });

  it("leaves a tool nobody here knows to be shown as it was sent", () => {
    expect(calendarRequest("merge_events", {}, here)).toBeUndefined();
  });
});
