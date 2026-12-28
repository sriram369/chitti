/**
 * Where events go on the page. Days are counted since 1970 and times are minutes on the wall clock,
 * so a day in which the clocks change is laid out like any other.
 */
import type {
  ChittiCalendarChange,
  ChittiCalendarEvent,
  ChittiCalendarInfo,
  ChittiCalendarTime,
} from "@t3tools/contracts/chittiCalendar";

export const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * 60_000;
/** The least room an event gets, or its title could not be read. */
const LEAST_MINUTES = 24;

const wallMs = (at: Date) =>
  Date.UTC(at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes());

export const dayOf = (at: Date) => Math.floor(wallMs(at) / DAY_MS);

/** The first instant of a day here. */
export function startOfDay(day: number): Date {
  const utc = new Date(day * DAY_MS);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

/** 1970 began on a Thursday. */
export const weekStart = (day: number, firstWeekday: number) =>
  day - ((((day + 4 - firstWeekday) % 7) + 7) % 7);

/** A place on the wall clock. `at` is that clock read as if it were UTC, for formatting. */
interface Wall {
  readonly day: number;
  readonly minutes: number;
  readonly at: number;
}

const wallOf = (ms: number): Wall => {
  const day = Math.floor(ms / DAY_MS);
  return { day, minutes: Math.floor((ms - day * DAY_MS) / 60_000), at: ms };
};

export interface PlacedEvent {
  readonly event: ChittiCalendarEvent;
  readonly start: Wall;
  readonly end: Wall;
  /** The days it is on, both included. */
  readonly firstDay: number;
  readonly lastDay: number;
  /** Goes above the hours, because it takes whole days. */
  readonly banner: boolean;
  /** When it is over, as an instant. */
  readonly over: number;
}

function placed(event: ChittiCalendarEvent): PlacedEvent | null {
  const { allDay, start: from, end: to }: ChittiCalendarTime = event.time;
  if (allDay) {
    const start = wallOf(Date.parse(`${from}T00:00:00Z`));
    const end = wallOf(Date.parse(`${to}T00:00:00Z`));
    if (Number.isNaN(start.at) || Number.isNaN(end.at)) return null;
    const lastDay = Math.max(start.day, end.day - 1);
    const over = startOfDay(lastDay + 1).getTime();
    return { event, start, end, firstDay: start.day, lastDay, banner: true, over };
  }
  const begins = new Date(from);
  const ends = new Date(to);
  if (Number.isNaN(begins.getTime()) || Number.isNaN(ends.getTime())) return null;
  const start = wallOf(wallMs(begins));
  const end = wallOf(wallMs(ends));
  // One that ends at midnight is not on the day that begins then.
  const lastDay = Math.max(start.day, end.minutes === 0 ? end.day - 1 : end.day);
  return {
    event,
    start,
    end,
    firstDay: start.day,
    lastDay,
    banner: ends.getTime() - begins.getTime() >= DAY_MS,
    over: ends.getTime(),
  };
}

/** The events of the calendars that are shown. A meeting on two of them is one event. */
export function placedEvents(
  events: ReadonlyArray<ChittiCalendarEvent>,
  shown: ReadonlyArray<ChittiCalendarInfo>,
): ReadonlyArray<PlacedEvent> {
  const order = new Map(shown.map(({ id }, index) => [id, index]));
  const one = new Map<string, ChittiCalendarEvent>();
  for (const event of events) {
    const rank = order.get(event.calendarId);
    if (rank === undefined) continue;
    const other = one.get(event.id);
    if (other === undefined || rank < (order.get(other.calendarId) ?? 0)) one.set(event.id, event);
  }
  return [...one.values()]
    .flatMap((event) => placed(event) ?? [])
    .toSorted(
      (left, right) =>
        left.start.at - right.start.at ||
        right.end.at - left.end.at ||
        left.event.title.localeCompare(right.event.title) ||
        left.event.id.localeCompare(right.event.id),
    );
}

export interface Banner {
  readonly placed: PlacedEvent;
  /** Columns counted from the first day, both included. */
  readonly from: number;
  readonly to: number;
  readonly row: number;
  readonly before: boolean;
  readonly after: boolean;
}

/** Rows of whole-day events, each in the first row with room. */
export function bannersOf(
  events: ReadonlyArray<PlacedEvent>,
  firstDay: number,
  days: number,
): ReadonlyArray<Banner> {
  const last = firstDay + days - 1;
  const rows: Array<number> = [];
  return events
    .filter((event) => event.banner && event.firstDay <= last && event.lastDay >= firstDay)
    .toSorted(
      (left, right) =>
        Math.max(left.firstDay, firstDay) - Math.max(right.firstDay, firstDay) ||
        right.lastDay - left.lastDay,
    )
    .map((event) => {
      const from = Math.max(event.firstDay, firstDay) - firstDay;
      const to = Math.min(event.lastDay, last) - firstDay;
      const free = rows.findIndex((until) => until < from);
      const row = free === -1 ? rows.length : free;
      rows[row] = to;
      return {
        placed: event,
        from,
        to,
        row,
        before: event.firstDay < firstDay,
        after: event.lastDay > last,
      };
    });
}

export interface Block {
  readonly placed: PlacedEvent;
  /** Minutes of this day. */
  readonly from: number;
  readonly to: number;
  /** Beside the others of the same time, as parts of the width. */
  readonly left: number;
  readonly width: number;
}

/** A day's events by the hour, side by side where they overlap. */
export function blocksOf(events: ReadonlyArray<PlacedEvent>, day: number): ReadonlyArray<Block> {
  const pieces = events
    .filter((event) => !event.banner && event.firstDay <= day && event.lastDay >= day)
    .map((event) => {
      const from = event.firstDay === day ? event.start.minutes : 0;
      const end = event.lastDay === day && event.end.day === day ? event.end.minutes : DAY_MINUTES;
      // When the clocks go back, an event can end earlier on the clock than it began.
      const to = Math.min(DAY_MINUTES, Math.max(end, from + LEAST_MINUTES));
      return { placed: event, from: Math.min(from, DAY_MINUTES - LEAST_MINUTES), to };
    })
    .toSorted((left, right) => left.from - right.from || right.to - left.to);

  const blocks: Array<Block> = [];
  let group: Array<{ piece: (typeof pieces)[number]; column: number }> = [];
  let columns: Array<number> = [];
  const close = () => {
    for (const { piece, column } of group) {
      // It widens over the columns where nothing else is at its time.
      let span = 1;
      while (
        column + span < columns.length &&
        !group.some(
          (other) =>
            other.column === column + span &&
            other.piece.from < piece.to &&
            other.piece.to > piece.from,
        )
      ) {
        span += 1;
      }
      blocks.push({ ...piece, left: column / columns.length, width: span / columns.length });
    }
    group = [];
    columns = [];
  };
  for (const piece of pieces) {
    if (columns.every((until) => until <= piece.from)) close();
    const free = columns.findIndex((until) => until <= piece.from);
    const column = free === -1 ? columns.length : free;
    columns[column] = piece.to;
    group.push({ piece, column });
  }
  close();
  return blocks;
}

export interface ListedDay {
  readonly day: number;
  readonly events: ReadonlyArray<PlacedEvent>;
}

/** The days with something on them. Today without what is already over. */
export function listedDays(
  events: ReadonlyArray<PlacedEvent>,
  firstDay: number,
  days: number,
  now: number,
): ReadonlyArray<ListedDay> {
  const today = dayOf(new Date(now));
  return Array.from({ length: days }, (_, index) => firstDay + index).flatMap((day) => {
    const on = events.filter(
      (event) =>
        event.firstDay <= day && event.lastDay >= day && (day !== today || event.over > now),
    );
    return on.length === 0
      ? []
      : [{ day, events: on.toSorted((left, right) => Number(right.banner) - Number(left.banner)) }];
  });
}

/** What an agent last did to an event, or to all of the repeating one it belongs to. */
export function changeOf(
  { id, seriesId }: Pick<ChittiCalendarEvent, "id" | "seriesId">,
  changes: ReadonlyArray<ChittiCalendarChange>,
): ChittiCalendarChange | null {
  return (
    changes.find(
      ({ eventId, kind }) => kind !== "cancelled" && (eventId === id || eventId === seriesId),
    ) ?? null
  );
}
