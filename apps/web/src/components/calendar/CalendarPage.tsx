import type { ChittiCalendarChange, ChittiCalendarInfo } from "@t3tools/contracts/chittiCalendar";
import { Link } from "@tanstack/react-router";
import { T, useGT, useLocale, Var } from "gt-react";
import { BotIcon, CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { isElectron } from "~/env";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { formatDayAwareTimestamp, weekStartsOn } from "~/timestampFormat";
import { AppDialogHost } from "../apps/AppDialogs";
import { openAppDialog } from "../apps/appStore";
import { Alert, AlertAction, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { Menu, MenuCheckboxItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { RefreshIcon } from "../ui/refresh-icon";
import { SidebarInset } from "../ui/sidebar";
import { Spinner } from "../ui/spinner";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { dayOf, type PlacedEvent, placedEvents, weekStart } from "./calendar.logic";
import { CALENDAR_DOT } from "./calendarColors";
import { daysText } from "./calendarFormat";
import { ChangeFace, ChangeTime, EventDetails, useChangeText } from "./EventDetails";
import { type CalendarContext, colorOf } from "./EventTrigger";
import { LIST_DAYS, ListView } from "./ListView";
import { type CalendarState, useCalendar, useCalendarView, useShownCalendars } from "./useCalendar";
import { WEEK_DAYS, WeekView } from "./WeekView";

const LISTED_CHANGES = 20;

export function CalendarPage() {
  const gt = useGT();
  const locale = useLocale();
  const now = new Date(useMinuteTimestamp());
  const today = dayOf(now);
  const [savedView, setView] = useCalendarView();
  // A week does not fit on a phone.
  const view = useMediaQuery("max-md") ? "list" : savedView;
  const [chosenDay, setDay] = useState<number | null>(null);
  const day = chosenDay ?? today;
  const days = view === "week" ? WEEK_DAYS : LIST_DAYS;
  const firstDay = view === "week" ? weekStart(day, weekStartsOn ?? 0) : day;
  const calendar = useCalendar(firstDay, days);
  // In a fixed order, so a calendar keeps its color.
  const calendars = calendar.calendars.toSorted(
    (left, right) => Number(right.own) - Number(left.own),
  );
  const { shown, isShown, show } = useShownCalendars(calendars);
  const [details] = useState(() => PopoverCreateHandle<PlacedEvent>());
  const events = placedEvents(calendar.ready?.events ?? [], shown);
  const context: CalendarContext = {
    calendars,
    changes: calendar.changes,
    today,
    now: now.getTime(),
    details,
  };
  const loading = calendar.ready === null;
  const cannotShow =
    calendar.state === "ready" || calendar.state === "loading" ? null : calendar.state;
  const isNow = today >= firstDay && today < firstDay + days;
  return (
    <SidebarInset
      {...workspaceAreaProps("calendar", 1, gt`Calendar`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      {cannotShow !== null && !(cannotShow === "unreachable" && calendars.length > 0) ? (
        <CannotShow
          state={cannotShow}
          error={calendar.error}
          reading={calendar.reading}
          onAgain={calendar.refresh}
        />
      ) : (
        <WorkspacePageContainer width="expanded" className="min-h-0 flex-1 gap-4 pb-5">
          <div className="flex min-h-9 flex-wrap items-start gap-x-6 gap-y-3">
            <div className="flex min-w-64 flex-1 flex-col gap-1">
              <h1 className="font-semibold text-2xl tracking-tight">
                <T>Calendar</T>
              </h1>
              <p className="text-muted-foreground text-sm">
                <T>
                  Ask an agent in its chat to change something, such as “Move my dentist to Thursday
                  at 10.”
                </T>
              </p>
            </div>
            <div className="flex gap-2">
              <Changes changes={calendar.changes} />
              <Calendars calendars={calendars} isShown={isShown} show={show} />
            </div>
          </div>
          {calendar.ready === null ? null : calendar.error !== null ? (
            <Problem reading={calendar.reading} onAgain={calendar.refresh}>
              {calendar.error} <ReadAt at={calendar.readAt} />
            </Problem>
          ) : calendar.ready.unread.length === 0 ? null : (
            <Problem reading={calendar.reading} onAgain={calendar.refresh}>
              <T>
                Not everything in{" "}
                <Var>
                  {new Intl.ListFormat(locale, { type: "conjunction" }).format(
                    calendar.ready.unread,
                  )}
                </Var>{" "}
                could be read.
              </T>
            </Problem>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button size="sm" variant="outline" disabled={isNow} onClick={() => setDay(null)}>
              <T>Today</T>
            </Button>
            <div className="flex">
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={view === "week" ? gt`Week before` : gt`Two weeks before`}
                onClick={() => setDay(firstDay - days)}
              >
                <ChevronLeftIcon className="rtl:rotate-180" />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={view === "week" ? gt`Next week` : gt`Next two weeks`}
                onClick={() => setDay(firstDay + days)}
              >
                <ChevronRightIcon className="rtl:rotate-180" />
              </Button>
            </div>
            <p aria-live="polite" className="font-semibold text-base">
              {daysText(firstDay, firstDay + days - 1, today, locale)}
            </p>
            {view === "week" && !loading && events.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                <T>Nothing is planned this week.</T>
              </p>
            ) : null}
            <div className="ms-auto flex items-center gap-2">
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Look for changes`}
                disabled={calendar.reading}
                onClick={calendar.refresh}
              >
                <RefreshIcon refreshing={calendar.reading} />
              </Button>
              <ToggleGroup
                className="hidden md:flex"
                aria-label={gt`View`}
                value={[view]}
                onValueChange={([next]) => {
                  if (next === "week" || next === "list") setView(next);
                }}
              >
                <Toggle value="week">
                  <T>Week</T>
                </Toggle>
                <Toggle value="list">
                  <T>List</T>
                </Toggle>
              </ToggleGroup>
            </div>
          </div>
          {cannotShow !== null ? (
            <div className="flex min-h-0 flex-1 rounded-3xl bg-card shadow-sm/5">
              <CannotShow
                state={cannotShow}
                error={calendar.error}
                reading={calendar.reading}
                onAgain={calendar.refresh}
              />
            </div>
          ) : view === "week" ? (
            <WeekView
              // It scrolls to the morning once. From then on the place is the person's.
              key={calendars.length === 0 ? "first" : "read"}
              events={events}
              firstDay={firstDay}
              today={today}
              nowMinutes={now.getHours() * 60 + now.getMinutes()}
              loading={loading}
              context={context}
            />
          ) : (
            <ListView
              // Other days start at their top.
              key={firstDay}
              events={events}
              firstDay={firstDay}
              today={today}
              loading={loading}
              context={context}
            />
          )}
        </WorkspacePageContainer>
      )}
      <Popover handle={details}>
        {({ payload }) => (
          <PopoverPopup side={view === "week" ? "right" : "bottom"} width="lg">
            {payload === undefined ? null : (
              <EventDetails
                placed={payload}
                today={today}
                calendar={calendars.find(({ id }) => id === payload.event.calendarId)}
                color={colorOf(calendars, payload)}
                changes={calendar.changes}
              />
            )}
          </PopoverPopup>
        )}
      </Popover>
      <AppDialogHost onClosed={calendar.refresh} />
    </SidebarInset>
  );
}

function Problem({
  reading,
  onAgain,
  children,
}: {
  readonly reading: boolean;
  readonly onAgain: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Alert variant="warning">
      <AlertDescription>
        <span className="wrap-anywhere">{children}</span>
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline" disabled={reading} onClick={onAgain}>
          {reading ? <Spinner size="sm" aria-hidden /> : null}
          <T>Try again</T>
        </Button>
      </AlertAction>
    </Alert>
  );
}

function ReadAt({ at }: { readonly at: number }) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return at === 0 ? null : (
    <T>
      This is how it was at{" "}
      <Var>{formatDayAwareTimestamp(new Date(at).toISOString(), timestampFormat)}</Var>.
    </T>
  );
}

function Calendars({
  calendars,
  isShown,
  show,
}: {
  readonly calendars: ReadonlyArray<ChittiCalendarInfo>;
  readonly isShown: (calendar: ChittiCalendarInfo) => boolean;
  readonly show: (calendar: ChittiCalendarInfo, show: boolean) => void;
}) {
  if (calendars.length < 2) return null;
  return (
    <Menu>
      <MenuTrigger render={<Button variant="outline" />}>
        <CalendarDaysIcon />
        <T>Calendars</T>
      </MenuTrigger>
      <MenuPopup align="end" className="max-w-72">
        {calendars.map((calendar, index) => (
          <MenuCheckboxItem
            key={calendar.id}
            checked={isShown(calendar)}
            closeOnClick={false}
            onCheckedChange={(checked) => show(calendar, checked)}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  CALENDAR_DOT[index % CALENDAR_DOT.length],
                )}
              />
              <span className="min-w-0 truncate">{calendar.name}</span>
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** What agents did, with what they cancelled, which is no longer in the calendar to see. */
function Changes({ changes }: { readonly changes: ReadonlyArray<ChittiCalendarChange> }) {
  const text = useChangeText();
  if (changes.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <BotIcon />
        <T>By your agents</T>
      </PopoverTrigger>
      <PopoverPopup align="end" width="lg" padding="compact">
        <ul className="flex max-h-96 flex-col overflow-y-auto">
          {changes.slice(0, LISTED_CHANGES).map((change) => (
            <li key={change.id} className="flex min-w-0 items-center gap-2.5 py-2 text-sm">
              <ChangeFace change={change} />
              <span className="min-w-0 flex-1 wrap-anywhere">{text(change, true)}</span>
              <ChangeTime change={change} />
            </li>
          ))}
        </ul>
      </PopoverPopup>
    </Popover>
  );
}

/** Why there is no calendar to show, and the one thing to do about it. */
function CannotShow({
  state,
  error,
  reading,
  onAgain,
}: {
  readonly state: Exclude<CalendarState, "ready" | "loading">;
  readonly error: string | null;
  readonly reading: boolean;
  readonly onAgain: () => void;
}) {
  const connect = () => openAppDialog({ kind: "connect", app: "google-calendar" });
  const content = (() => {
    switch (state) {
      case "off":
        return {
          title: <T>Your week, right here</T>,
          text: (
            <T>
              See your Google Calendar in Chitti, and let agents plan with you. They ask before they
              add, change or cancel anything.
            </T>
          ),
          action: (
            <Button variant="accent" onClick={connect}>
              <T>Connect Google Calendar</T>
            </Button>
          ),
        };
      case "not_connected":
        return {
          title: <T>Google Calendar is not connected</T>,
          text: (
            <T>
              Your Claude account has no access to Google Calendar right now. Connect it there
              again, and your week is back.
            </T>
          ),
          action: (
            <Button variant="accent" onClick={connect}>
              <T>Connect Google Calendar</T>
            </Button>
          ),
        };
      case "no_claude":
        return {
          title: <T>Sign in to Claude first</T>,
          text: (
            <T>
              Chitti reads your calendar through your Claude account, and nobody is signed in to
              Claude here.
            </T>
          ),
          action: (
            <Button variant="accent" render={<Link to="/settings/providers" />}>
              <T>Sign in to Claude</T>
            </Button>
          ),
        };
      case "old_claude":
        return {
          title: <T>Claude needs an update</T>,
          text: (
            <T>
              The Claude Code on this computer is too old to show your calendar. Update it in
              Settings, then come back.
            </T>
          ),
          action: (
            <Button variant="accent" render={<Link to="/settings/providers" />}>
              <T>Open Settings</T>
            </Button>
          ),
        };
      case "unreachable":
        return {
          title: <T>Your calendar could not be loaded</T>,
          text: error,
          action: (
            <Button disabled={reading} onClick={onAgain}>
              {reading ? <Spinner size="sm" aria-hidden /> : null}
              <T>Try again</T>
            </Button>
          ),
        };
    }
  })();
  return (
    <Empty size="hero" className="flex-1">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon">
          <CalendarDaysIcon />
        </EmptyMedia>
        <EmptyTitle>{content.title}</EmptyTitle>
        <EmptyDescription>{content.text}</EmptyDescription>
        <div className="mt-5">{content.action}</div>
      </EmptyHeader>
    </Empty>
  );
}
