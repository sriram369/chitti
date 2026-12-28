import { T, useGT, useLocale, Var } from "gt-react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { formatShortTimestamp } from "~/timestampFormat";
import { Skeleton } from "../ui/skeleton";
import { changeOf, listedDays, type PlacedEvent } from "./calendar.logic";
import { CALENDAR_DOT } from "./calendarColors";
import { dayText, timesText } from "./calendarFormat";
import { ChangeFace, eventTitle, useChangeText } from "./EventDetails";
import { type CalendarContext, colorOf, EventTrigger } from "./EventTrigger";

export const LIST_DAYS = 14;

export function ListView({
  events,
  firstDay,
  today,
  loading,
  context,
}: {
  readonly events: ReadonlyArray<PlacedEvent>;
  readonly firstDay: number;
  readonly today: number;
  readonly loading: boolean;
  readonly context: CalendarContext;
}) {
  const locale = useLocale();
  const days = listedDays(events, firstDay, LIST_DAYS, context.now);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-3xl bg-card px-3 shadow-sm/5 sm:px-5">
      {loading ? (
        <div className="flex flex-col gap-3 py-5" aria-hidden>
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} shape="card" className="h-11" />
          ))}
        </div>
      ) : days.length === 0 ? (
        <p className="flex h-full min-h-40 items-center justify-center text-center text-muted-foreground text-sm">
          <T>Nothing is planned for these two weeks.</T>
        </p>
      ) : (
        <ol>
          {days.map(({ day, events: listed }) => (
            <li
              key={day}
              className="grid gap-x-4 border-border border-t py-3 first:border-t-0 sm:grid-cols-[7.5rem_minmax(0,1fr)]"
            >
              <h2
                aria-current={day === today ? "date" : undefined}
                className="flex items-baseline gap-1.5 px-2 py-2.5 font-semibold text-sm sm:flex-col sm:gap-0 sm:px-0"
              >
                {day === today ? (
                  <T>Today</T>
                ) : day === today + 1 ? (
                  <T>Tomorrow</T>
                ) : (
                  dayText(day, locale, { weekday: "long" })
                )}
                <span className="font-normal text-muted-foreground text-xs">
                  {dayText(day, locale, { month: "long", day: "numeric" })}
                </span>
              </h2>
              <ul className="min-w-0">
                {listed.map((placed) => (
                  <li key={placed.event.id}>
                    <EventRow placed={placed} day={day} context={context} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function EventRow({
  placed,
  day,
  context,
}: {
  readonly placed: PlacedEvent;
  readonly day: number;
  readonly context: CalendarContext;
}) {
  const gt = useGT();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const changeText = useChangeText();
  const { event, firstDay, lastDay } = placed;
  const change = changeOf(event, context.changes);
  const days = lastDay - firstDay + 1;
  const line = [
    days > 1 ? gt`Day ${{ day: day - firstDay + 1 }} of ${{ days }}` : "",
    event.answer === "waiting" ? gt`Waits for your answer` : "",
    event.location,
    change === null ? "" : changeText(change, false),
  ].filter((part) => part !== "");
  return (
    <EventTrigger
      plain
      placed={placed}
      context={context}
      className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-accent data-popup-open:bg-accent"
    >
      <span
        aria-hidden
        className={cn(
          "h-9 w-1 shrink-0 rounded-full",
          CALENDAR_DOT[colorOf(context.calendars, placed)],
        )}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 sm:flex-row sm:items-center">
        <span className="shrink-0 text-muted-foreground text-xs tabular-nums sm:w-36 sm:text-sm">
          {event.time.allDay || (day > firstDay && day < lastDay) ? (
            <T>All day</T>
          ) : days === 1 ? (
            timesText(placed, locale, timestampFormat)
          ) : day === firstDay ? (
            <T>
              From <Var>{formatShortTimestamp(event.time.start, timestampFormat)}</Var>
            </T>
          ) : (
            <T>
              Until <Var>{formatShortTimestamp(event.time.end, timestampFormat)}</Var>
            </T>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn("truncate font-medium text-sm", event.answer === "no" && "line-through")}
          >
            <bdi>{eventTitle(event, gt)}</bdi>
          </span>
          {line.length === 0 ? null : (
            <span className="truncate text-muted-foreground text-xs">{line.join(" · ")}</span>
          )}
        </span>
      </span>
      {change === null ? null : <ChangeFace change={change} />}
    </EventTrigger>
  );
}
