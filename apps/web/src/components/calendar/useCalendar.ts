import { useAtomValue } from "@effect/atom-react";
import type {
  ChittiCalendarChange,
  ChittiCalendarInfo,
  ChittiCalendarResult,
} from "@t3tools/contracts/chittiCalendar";
import * as Schema from "effect/Schema";
import { useState } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { usesAccountApps } from "../apps/apps.logic";
import { useAppSettings } from "../apps/useApps";
import { startOfDay } from "./calendar.logic";

const ShownChoices = Schema.Record(Schema.String, Schema.Boolean);
const View = Schema.Literals(["week", "list"]);
const NO_CHANGES: ReadonlyArray<ChittiCalendarChange> = [];
const NO_CALENDARS: ReadonlyArray<ChittiCalendarInfo> = [];

export type CalendarState = "loading" | "off" | "unreachable" | ChittiCalendarResult["status"];

/** The person's calendar over some days. Read only when they let Chitti use it. */
export function useCalendar(firstDay: number, days: number) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const settings = useAppSettings();
  const on = settings !== null && usesAccountApps(settings);
  const query = useEnvironmentQuery(
    environmentId === null || !on
      ? null
      : serverEnvironment.chittiCalendarEvents({
          environmentId,
          input: {
            from: startOfDay(firstDay).toISOString(),
            to: startOfDay(firstDay + days).toISOString(),
          },
        }),
  );
  const live = useEnvironmentQuery(
    environmentId === null || !on
      ? null
      : serverEnvironment.chittiCalendarChangesLive({ environmentId, input: {} }),
  );
  const ready = query.data?.status === "ready" ? query.data : null;
  // Another week keeps the calendars and what is wrong with the connection on screen meanwhile.
  const [last, setLast] = useState(query.data);
  if (query.data !== null && query.data !== last) setLast(query.data);
  const state: CalendarState =
    settings === null
      ? "loading"
      : !on
        ? "off"
        : query.data !== null
          ? query.data.status
          : query.error !== null
            ? "unreachable"
            : last !== null && last.status !== "ready"
              ? last.status
              : "loading";
  return {
    state,
    ready,
    calendars: last?.status === "ready" ? last.calendars : NO_CALENDARS,
    changes: live.data?.changes ?? NO_CHANGES,
    error: query.error,
    readAt: query.dataUpdatedAt,
    reading: query.isPending,
    refresh: query.refresh,
  };
}

/** Which calendars are shown. One the person only follows, such as holidays, starts hidden. */
export function useShownCalendars(calendars: ReadonlyArray<ChittiCalendarInfo>) {
  const [chosen, setChosen] = useLocalStorage("chitti:calendar:shown", {}, ShownChoices);
  const isShown = ({ id, own }: ChittiCalendarInfo) => chosen[id] ?? own;
  return {
    // The person's own come first, so a meeting on several is drawn as theirs.
    shown: calendars
      .filter(isShown)
      .toSorted((left, right) => Number(right.own) - Number(left.own)),
    isShown,
    show: ({ id }: ChittiCalendarInfo, show: boolean) =>
      setChosen((before) => ({ ...before, [id]: show })),
  };
}

export const useCalendarView = () => useLocalStorage("chitti:calendar:view", "week", View);
