import type { ChittiCalendarEvent } from "@t3tools/contracts/chittiCalendar";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import {
  bannersOf,
  blocksOf,
  dayOf,
  listedDays,
  placedEvents,
  startOfDay,
  weekStart,
} from "./calendar.logic";

const OWN = { id: "own", name: "Own", own: true };
const TEAM = { id: "team", name: "Team", own: false };

const event = (
  id: string,
  start: string,
  end: string,
  more: Partial<ChittiCalendarEvent> = {},
): ChittiCalendarEvent => ({
  id,
  seriesId: null,
  calendarId: "own",
  title: id,
  time: { allDay: !start.includes("T"), start, end },
  location: "",
  notes: "",
  link: null,
  callLink: null,
  answer: null,
  guests: [],
  ...more,
});

const place = (...events: ReadonlyArray<ChittiCalendarEvent>) => placedEvents(events, [OWN]);
const dayNamed = (day: string) => dayOf(new Date(`${day}T12:00:00`));
const blocks = (day: string, ...events: ReadonlyArray<ChittiCalendarEvent>) =>
  blocksOf(place(...events), dayNamed(day)).map(({ placed, from, to, left, width }) => [
    placed.event.id,
    from / 60,
    to / 60,
    left,
    width,
  ]);

describe("calendar layout", () => {
  beforeAll(() => {
    vi.stubEnv("TZ", "America/New_York");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("puts overlapping events side by side and gives the free width back", () => {
    expect(
      blocks(
        "2027-01-05",
        event("long", "2027-01-05T09:00:00-05:00", "2027-01-05T12:00:00-05:00"),
        event("early", "2027-01-05T09:30:00-05:00", "2027-01-05T10:30:00-05:00"),
        event("third", "2027-01-05T10:00:00-05:00", "2027-01-05T10:30:00-05:00"),
        event("late", "2027-01-05T11:00:00-05:00", "2027-01-05T12:00:00-05:00"),
        event("alone", "2027-01-05T12:00:00-05:00", "2027-01-05T13:00:00-05:00"),
      ),
    ).toEqual([
      ["long", 9, 12, 0, 1 / 3],
      ["early", 9.5, 10.5, 1 / 3, 1 / 3],
      ["third", 10, 10.5, 2 / 3, 1 / 3],
      ["late", 11, 12, 1 / 3, 2 / 3],
      ["alone", 12, 13, 0, 1],
    ]);
  });

  it("splits a night at midnight, and keeps one that ends then on its own day", () => {
    const night = event("night", "2027-01-05T22:00:00-05:00", "2027-01-06T06:00:00-05:00");
    const late = event("late", "2027-01-05T23:00:00-05:00", "2027-01-06T00:00:00-05:00");
    expect(blocks("2027-01-05", night, late)).toEqual([
      ["night", 22, 24, 0, 0.5],
      ["late", 23, 24, 0.5, 0.5],
    ]);
    expect(blocks("2027-01-06", night, late)).toEqual([["night", 0, 6, 0, 1]]);
  });

  it("shows the time on the clock when the clocks change", () => {
    expect(
      blocks(
        "2027-03-14",
        event("spring", "2027-03-14T01:30:00-05:00", "2027-03-14T03:30:00-04:00"),
        event("noon", "2027-03-14T12:00:00-04:00", "2027-03-14T13:00:00-04:00"),
      ),
    ).toEqual([
      ["spring", 1.5, 3.5, 0, 1],
      ["noon", 12, 13, 0, 1],
    ]);
    // An hour that ends earlier on the clock than it began still has a size.
    const [autumn] = blocks(
      "2026-11-01",
      event("autumn", "2026-11-01T01:30:00-04:00", "2026-11-01T01:15:00-05:00"),
    );
    expect(autumn?.slice(1, 3)).toEqual([1.5, 1.9]);
    expect(startOfDay(dayNamed("2026-11-01") + 1).toISOString()).toBe("2026-11-02T05:00:00.000Z");
  });

  it("puts whole days above the hours, in as few rows as fit", () => {
    const first = dayNamed("2027-01-03");
    const banners = bannersOf(
      place(
        event("trip", "2027-01-01", "2027-01-05"),
        event("birthday", "2027-01-04", "2027-01-05"),
        event("conference", "2027-01-05T08:00:00-05:00", "2027-01-12T17:00:00-05:00"),
        event("gone", "2027-01-01", "2027-01-03"),
      ),
      first,
      7,
    ).map(({ placed, from, to, row, before, after }) => [
      placed.event.id,
      from,
      to,
      row,
      before,
      after,
    ]);
    expect(banners).toEqual([
      ["trip", 0, 1, 0, true, false],
      ["birthday", 1, 1, 1, false, false],
      ["conference", 2, 6, 0, false, true],
    ]);
  });

  it("shows a meeting that is on two calendars once, as the person's own", () => {
    const own = event("meeting", "2027-01-05T09:00:00-05:00", "2027-01-05T10:00:00-05:00");
    const events = [{ ...own, calendarId: "team" }, own];
    expect(placedEvents(events, [OWN, TEAM]).map((found) => found.event.calendarId)).toEqual([
      "own",
    ]);
    expect(placedEvents(events, [TEAM]).map((found) => found.event.calendarId)).toEqual(["team"]);
  });

  it("lists what is still to come today and all of the other days", () => {
    const day = dayNamed("2027-01-05");
    const events = place(
      event("morning", "2027-01-05T09:00:00-05:00", "2027-01-05T10:00:00-05:00"),
      event("evening", "2027-01-05T19:00:00-05:00", "2027-01-05T20:00:00-05:00"),
      event("holiday", "2027-01-05", "2027-01-07"),
    );
    const now = Date.parse("2027-01-05T12:00:00-05:00");
    const listed = (from: number, at: number) =>
      listedDays(events, from, 14, at).map((found) => found.events.map(({ event }) => event.id));
    expect(listed(day, now)).toEqual([["holiday", "evening"], ["holiday"]]);
    expect(listed(day, now + 3 * 24 * 60 * 60_000)).toEqual([
      ["holiday", "morning", "evening"],
      ["holiday"],
    ]);
  });

  it("finds the first day of a week that begins on any weekday", () => {
    const monday = dayNamed("2027-01-04");
    expect(weekStart(monday + 2, 1)).toBe(monday);
    expect(weekStart(monday, 0)).toBe(monday - 1);
    expect(weekStart(monday, 1)).toBe(monday);
  });
});
