import { useGT, useLocale } from "gt-react";
import { type CSSProperties, useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp, formatTimeOfDay } from "~/timestampFormat";
import { Skeleton } from "../ui/skeleton";
import {
  bannersOf,
  type Block,
  blocksOf,
  changeOf,
  DAY_MINUTES,
  type PlacedEvent,
} from "./calendar.logic";
import { dayText, timesText } from "./calendarFormat";
import { type CalendarContext, EventTrigger } from "./EventTrigger";
import { ChangeFace, eventTitle } from "./EventDetails";

export const WEEK_DAYS = 7;
const HOUR_PX = 48;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const COLUMNS = "grid grid-cols-[4rem_repeat(7,minmax(5.5rem,1fr))]";
/** Below these minutes only the title fits. */
const ONE_LINE_MINUTES = 45;
const PLACE_MINUTES = 75;
/** Made-up places that look like a week while the real one is on its way. */
const LOADING_BLOCKS = [
  [0, 9, 1],
  [1, 10.5, 1.5],
  [2, 9, 1],
  [2, 14, 2],
  [3, 11, 1],
  [4, 9, 1],
  [4, 13, 1],
] as const;

const percent = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`;

/** Opens the week where the day begins, or a little above an event before that. */
const scrollToMorning = (events: ReadonlyArray<PlacedEvent>) => (scroller: HTMLElement | null) => {
  if (scroller === null) return;
  const first = Math.min(
    8 * 60,
    ...events.filter(({ banner }) => !banner).map(({ start }) => start.minutes),
  );
  scroller.scrollTop = Math.max(0, first / 60 - 0.5) * HOUR_PX;
};

export function WeekView({
  events,
  firstDay,
  today,
  nowMinutes,
  loading,
  context,
}: {
  readonly events: ReadonlyArray<PlacedEvent>;
  readonly firstDay: number;
  readonly today: number;
  readonly nowMinutes: number;
  readonly loading: boolean;
  readonly context: CalendarContext;
}) {
  const gt = useGT();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [scrollOnce] = useState(() => scrollToMorning(events));
  const days = Array.from({ length: WEEK_DAYS }, (_, index) => firstDay + index);
  const banners = bannersOf(events, firstDay, WEEK_DAYS);
  const rows = Math.max(0, ...banners.map(({ row }) => row + 1));
  return (
    <div
      ref={scrollOnce}
      role="region"
      aria-label={gt`Week`}
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-3xl bg-card shadow-sm/5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <div className="min-w-fit">
        <div className="sticky top-0 z-30 border-border border-b bg-card">
          <div className={COLUMNS}>
            <span className="sticky start-0 bg-card" />
            {days.map((day) => (
              <div
                key={day}
                aria-current={day === today ? "date" : undefined}
                className="flex items-center justify-center gap-1.5 py-2.5 text-muted-foreground text-xs"
              >
                {dayText(day, locale, { weekday: "short" })}
                <span
                  className={cn(
                    "flex h-6 min-w-6 items-center justify-center rounded-full px-1 font-semibold text-sm tabular-nums",
                    day === today ? "bg-primary text-primary-foreground" : "text-foreground",
                  )}
                >
                  {dayText(day, locale, { day: "numeric" })}
                </span>
              </div>
            ))}
          </div>
          {rows === 0 ? null : (
            <div
              className={cn(COLUMNS, "gap-y-0.5 pb-1.5")}
              style={{ gridTemplateRows: `repeat(${rows}, minmax(0, auto))` }}
            >
              {banners.map(({ placed, from, to, row, before, after }) => (
                <EventTrigger
                  key={placed.event.id}
                  placed={placed}
                  context={context}
                  className={cn(
                    "mx-0.5 flex h-6 min-w-0 items-center gap-1 px-2 text-xs",
                    before ? "rounded-s-none" : "rounded-s-md",
                    after ? "rounded-e-none" : "rounded-e-md",
                  )}
                  style={{ gridColumn: `${from + 2} / ${to + 3}`, gridRow: row + 1 }}
                >
                  <EventName placed={placed} context={context} />
                </EventTrigger>
              ))}
            </div>
          )}
        </div>
        <div className={cn(COLUMNS, "relative")} style={{ height: HOUR_PX * HOURS.length }}>
          <div aria-hidden className="pointer-events-none absolute inset-0 start-16">
            {HOURS.slice(1).map((hour) => (
              <div
                key={hour}
                className="absolute inset-x-0 border-border/60 border-t"
                style={{ top: hour * HOUR_PX }}
              />
            ))}
          </div>
          <div aria-hidden className="sticky start-0 z-20 bg-card">
            {HOURS.slice(1).map((hour) => (
              <span
                key={hour}
                className="absolute end-2 -translate-y-1/2 whitespace-nowrap text-2xs text-muted-foreground tabular-nums"
                style={{ top: hour * HOUR_PX }}
              >
                {formatTimeOfDay(`${hour}:00`, timestampFormat)}
              </span>
            ))}
          </div>
          {days.map((day, column) => (
            <div
              key={day}
              role="group"
              aria-label={dayText(day, locale, { weekday: "long", month: "long", day: "numeric" })}
              className={cn(
                "relative min-w-0 border-border/60 border-s",
                day === today && "bg-muted/40",
              )}
            >
              {loading
                ? LOADING_BLOCKS.filter(([at]) => at === column).map(([, hour, hours]) => (
                    <Skeleton
                      key={hour}
                      shape="card"
                      className="absolute inset-x-1"
                      style={{ top: hour * HOUR_PX, height: hours * HOUR_PX - 2 }}
                    />
                  ))
                : blocksOf(events, day).map((block) => (
                    <EventBlock key={block.placed.event.id} block={block} context={context} />
                  ))}
              {day === today ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 z-10 border-destructive border-t-2 before:absolute before:-start-1 before:-top-[5px] before:size-2 before:rounded-full before:bg-destructive"
                  style={{ top: percent(nowMinutes) }}
                />
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function EventName({
  placed: { event },
  context,
}: {
  readonly placed: PlacedEvent;
  readonly context: CalendarContext;
}) {
  const gt = useGT();
  const change = changeOf(event, context.changes);
  return (
    <>
      {change === null ? null : <ChangeFace change={change} />}
      <span className={cn("min-w-0 truncate font-medium", event.answer === "no" && "line-through")}>
        <bdi>{eventTitle(event, gt)}</bdi>
      </span>
    </>
  );
}

function EventBlock({
  block: { placed, from, to, left, width },
  context,
}: {
  readonly block: Block;
  readonly context: CalendarContext;
}) {
  const gt = useGT();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { event } = placed;
  const minutes = to - from;
  const change = changeOf(event, context.changes);
  // Beside another event there is only room for when it begins, and the next day has the rest.
  const times =
    width < 1 || placed.lastDay > placed.firstDay
      ? formatShortTimestamp(event.time.start, timestampFormat)
      : timesText(placed, locale, timestampFormat);
  const place: CSSProperties = {
    top: `calc(${percent(from)} + 1px)`,
    height: `calc(${percent(minutes)} - 2px)`,
    insetInlineStart: `calc(${left * 100}% + 2px)`,
    width: `calc(${width * 100}% - 4px)`,
  };
  if (minutes < ONE_LINE_MINUTES) {
    return (
      <EventTrigger
        placed={placed}
        context={context}
        style={place}
        className="absolute flex min-w-0 items-center gap-1 overflow-hidden rounded-md px-1.5 text-2xs"
      >
        <EventName placed={placed} context={context} />
      </EventTrigger>
    );
  }
  return (
    <EventTrigger
      placed={placed}
      context={context}
      style={place}
      className="absolute flex min-w-0 flex-col items-stretch overflow-hidden rounded-lg px-2 py-1 text-start text-xs"
    >
      <span className="flex min-w-0 items-start gap-1 font-medium leading-4">
        <span
          className={cn(
            "min-w-0 flex-1 wrap-anywhere",
            minutes < PLACE_MINUTES ? "truncate" : "line-clamp-2",
            event.answer === "no" && "line-through",
          )}
        >
          <bdi>{eventTitle(event, gt)}</bdi>
        </span>
        {change === null ? null : <ChangeFace change={change} />}
      </span>
      <span className="truncate text-2xs leading-4 opacity-80">{times}</span>
    </EventTrigger>
  );
}
