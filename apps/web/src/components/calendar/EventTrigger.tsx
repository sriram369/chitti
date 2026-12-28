import type { ChittiCalendarChange, ChittiCalendarInfo } from "@t3tools/contracts/chittiCalendar";
import { useGT, useLocale } from "gt-react";
import type { CSSProperties, ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { type PopoverCreateHandle, PopoverTrigger } from "../ui/popover";
import type { PlacedEvent } from "./calendar.logic";
import { CALENDAR_LOOK } from "./calendarColors";
import { whenText } from "./calendarFormat";
import { eventTitle } from "./EventDetails";

export interface CalendarContext {
  /** Every calendar, in the order that gives each its color. */
  readonly calendars: ReadonlyArray<ChittiCalendarInfo>;
  readonly changes: ReadonlyArray<ChittiCalendarChange>;
  readonly today: number;
  readonly now: number;
  readonly details: ReturnType<typeof PopoverCreateHandle<PlacedEvent>>;
}

export const colorOf = (
  calendars: ReadonlyArray<ChittiCalendarInfo>,
  { event }: PlacedEvent,
): number =>
  Math.max(
    0,
    calendars.findIndex(({ id }) => id === event.calendarId),
  ) % CALENDAR_LOOK.length;

/** An event as a button in its calendar's color. An open invitation has only an outline. */
export function EventTrigger({
  placed,
  context,
  className,
  style,
  plain = false,
  children,
}: {
  readonly placed: PlacedEvent;
  readonly context: CalendarContext;
  readonly className?: string;
  readonly style?: CSSProperties;
  /** Without the calendar's color, for a list that shows it beside the event. */
  readonly plain?: boolean;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { event, over } = placed;
  const open = event.answer === "waiting" || event.answer === "maybe";
  return (
    <PopoverTrigger
      handle={context.details}
      payload={placed}
      aria-label={`${eventTitle(event, gt)}, ${whenText(placed, context.today, locale, timestampFormat)}`}
      render={
        <button
          type="button"
          style={style}
          className={cn(
            "cursor-pointer outline-none focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            plain ? null : CALENDAR_LOOK[colorOf(context.calendars, placed)],
            !plain && open && "border border-current/50 border-dashed bg-card",
            (over <= context.now || event.answer === "no") && "opacity-60",
            className,
          )}
        />
      }
    >
      {children}
    </PopoverTrigger>
  );
}
