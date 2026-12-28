import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type {
  ChittiCalendarAnswer,
  ChittiCalendarChange,
  ChittiCalendarInfo,
} from "@t3tools/contracts/chittiCalendar";
import { type Msg, msg, T, useGT, useLocale, useMessages } from "gt-react";
import {
  AlignLeftIcon,
  BotIcon,
  CalendarIcon,
  CheckIcon,
  CircleHelpIcon,
  ClockIcon,
  ExternalLinkIcon,
  type LucideIcon,
  MapPinIcon,
  RepeatIcon,
  UsersIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useChittiAgents } from "~/state/chittiAgents";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { AgentAvatar } from "../agents/AgentAvatar";
import { Button } from "../ui/button";
import { PopoverTitle } from "../ui/popover";
import { changeOf, type PlacedEvent } from "./calendar.logic";
import { CALENDAR_DOT } from "./calendarColors";
import { whenText } from "./calendarFormat";

const ANSWERS: Readonly<
  Record<ChittiCalendarAnswer, { icon: LucideIcon; label: string | Msg; className: string }>
> = {
  yes: { icon: CheckIcon, label: msg`Comes`, className: "text-success-foreground" },
  maybe: { icon: CircleHelpIcon, label: msg`Maybe comes`, className: "text-warning-foreground" },
  no: { icon: XIcon, label: msg`Does not come`, className: "text-destructive-foreground" },
  waiting: { icon: ClockIcon, label: msg`Has not answered`, className: "text-muted-foreground" },
};

const OWN_ANSWERS: Readonly<Record<ChittiCalendarAnswer, string | Msg>> = {
  yes: msg`You said yes`,
  maybe: msg`You said maybe`,
  no: msg`You said no`,
  waiting: msg`You have not answered this invitation`,
};

export const eventTitle = (
  { title }: { readonly title: string },
  gt: ReturnType<typeof useGT>,
): string => title || gt({ context: "an event without a title" })`Busy`;

const agentOf = (change: ChittiCalendarChange, agents: ReadonlyArray<ChittiAgent> | null) =>
  agents?.find(({ id }) => id === change.agentId) ?? null;

/** The face of who did it. A chat that is no agent's has none. */
export function ChangeFace({ change }: { readonly change: ChittiCalendarChange }) {
  const agent = agentOf(change, useChittiAgents().all);
  return agent === null ? (
    <span
      aria-hidden
      className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    >
      <BotIcon className="size-3" />
    </span>
  ) : (
    <AgentAvatar avatar={agent.avatar} size="xs" />
  );
}

/** "Maya moved this", or with the event's name where it stands on its own. */
export function useChangeText() {
  const gt = useGT();
  const { all } = useChittiAgents();
  return (change: ChittiCalendarChange, named: boolean): string => {
    const name = agentOf(change, all)?.name ?? gt`A chat`;
    const title = change.title === "" ? gt`an event` : `“${change.title}”`;
    switch (change.kind) {
      case "added":
        return named ? gt`${{ name }} added ${{ title }}` : gt`${{ name }} added this`;
      case "changed":
        return named ? gt`${{ name }} changed ${{ title }}` : gt`${{ name }} changed this`;
      case "cancelled":
        return named ? gt`${{ name }} cancelled ${{ title }}` : gt`${{ name }} cancelled this`;
      case "answered":
        return named
          ? gt`${{ name }} answered the invitation to ${{ title }}`
          : gt`${{ name }} answered this invitation`;
    }
  };
}

export function ChangeTime({ change }: { readonly change: ChittiCalendarChange }) {
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return (
    <span className="shrink-0 text-muted-foreground text-xs">
      {formatDayAwareTimestamp(
        new Date(change.at).toISOString(),
        timestampFormat,
        undefined,
        undefined,
        m,
      )}
    </span>
  );
}

function Row({
  icon: Icon,
  children,
}: {
  readonly icon: LucideIcon;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 gap-2.5 text-sm">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 select-text wrap-anywhere">{children}</div>
    </div>
  );
}

const isWebAddress = (value: string) => /^https?:\/\/\S+$/i.test(value);

export function EventDetails({
  placed,
  today,
  calendar,
  color,
  changes,
}: {
  readonly placed: PlacedEvent;
  readonly today: number;
  readonly calendar: ChittiCalendarInfo | undefined;
  readonly color: number;
  readonly changes: ReadonlyArray<ChittiCalendarChange>;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const changeText = useChangeText();
  const { event } = placed;
  const change = changeOf(event, changes);
  const joins = event.callLink ?? (isWebAddress(event.location) ? event.location : null);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <PopoverTitle className="wrap-anywhere select-text">
        <bdi>{eventTitle(event, gt)}</bdi>
      </PopoverTitle>
      <Row icon={ClockIcon}>
        {whenText(placed, today, locale, timestampFormat)}
        {event.time.allDay ? (
          <span className="text-muted-foreground">
            {" · "}
            <T>All day</T>
          </span>
        ) : null}
      </Row>
      {event.seriesId === null ? null : (
        <Row icon={RepeatIcon}>
          <T>Repeats</T>
        </Row>
      )}
      {event.location === "" || event.location === joins ? null : (
        <Row icon={MapPinIcon}>{event.location}</Row>
      )}
      {event.answer === null ? null : (
        <Row icon={ANSWERS[event.answer].icon}>{m(OWN_ANSWERS[event.answer])}</Row>
      )}
      {event.guests.length === 0 ? null : (
        <Row icon={UsersIcon}>
          <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto">
            {event.guests.map(({ name, answer, organizer, self }, index) => {
              const { icon: Icon, label, className } = ANSWERS[answer];
              return (
                // oxlint-disable-next-line react/no-array-index-key -- two guests can have one name, and the list never reorders in place
                <li key={`${index}:${name}`} className="flex min-w-0 items-center gap-1.5">
                  <span className="min-w-0 truncate">
                    {self ? <T>You</T> : <bdi>{name}</bdi>}
                    {organizer ? (
                      <span className="text-muted-foreground">
                        {" · "}
                        <T>Organizer</T>
                      </span>
                    ) : null}
                  </span>
                  <Icon role="img" aria-label={m(label)} className={cn("size-3.5", className)} />
                </li>
              );
            })}
          </ul>
        </Row>
      )}
      {event.notes === "" ? null : (
        <Row icon={AlignLeftIcon}>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-muted-foreground">
            {event.notes}
          </p>
        </Row>
      )}
      {calendar === undefined ? null : (
        <Row icon={CalendarIcon}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", CALENDAR_DOT[color])} />
            <span className="min-w-0 truncate">{calendar.name}</span>
          </span>
        </Row>
      )}
      {change === null ? null : (
        <p className="flex min-w-0 items-center gap-2 rounded-xl bg-muted px-2.5 py-2 text-sm">
          <ChangeFace change={change} />
          <span className="min-w-0 flex-1 wrap-anywhere">{changeText(change, false)}</span>
          <ChangeTime change={change} />
        </p>
      )}
      {joins === null && event.link === null ? null : (
        <div className="flex flex-wrap gap-2 pt-1">
          {joins === null ? null : (
            <Button
              size="sm"
              variant="accent"
              render={<a href={joins} target="_blank" rel="noreferrer" />}
            >
              <VideoIcon aria-hidden />
              <T>Join the call</T>
            </Button>
          )}
          {event.link === null ? null : (
            <Button
              size="sm"
              variant="outline"
              render={<a href={event.link} target="_blank" rel="noreferrer" />}
            >
              <ExternalLinkIcon aria-hidden />
              <T>Open in Google Calendar</T>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
