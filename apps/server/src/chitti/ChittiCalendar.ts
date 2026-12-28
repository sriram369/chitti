/**
 * The person's Google Calendar, to look at. It is read through their Claude account, without the
 * model, and only while someone looks. Agents change it from their own chats, where the person is
 * asked first; what they did is written down here so the calendar can say who did it.
 */
import { ChittiAppsError } from "@t3tools/contracts/chittiApps";
import {
  ChittiCalendarChange,
  type ChittiCalendarChangeList,
  type ChittiCalendarInput,
  type ChittiCalendarResult,
} from "@t3tools/contracts/chittiCalendar";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import { ProviderAccountAppReadError } from "@t3tools/provider-core/server/errors";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import { forkParked } from "../serverActivation.ts";
import * as ChittiCore from "./ChittiCore.ts";
import {
  answeredEvent,
  calendarChangeKind,
  GoogleCalendarList,
  GoogleEventPage,
  readGoogleEvent,
} from "./googleCalendar.ts";

const GOOGLE_CALENDAR = "Google Calendar";
const LONGEST_MS = 62 * 24 * 60 * 60_000;
const PAGE_SIZE = 250;
/** Far more than anyone looks at. It ends a list that would never end by itself. */
const MOST_PAGES = 8;
const MOST_CALENDARS = 50;
const WAITING_TITLES = 100;

type Read = NonNullable<ProviderInstance["readAccountApp"]>;
type ReadReason = ProviderAccountAppReadError["reason"];

export class ChittiCalendar extends Context.Service<
  ChittiCalendar,
  {
    readonly events: (
      input: ChittiCalendarInput,
    ) => Effect.Effect<ChittiCalendarResult, ChittiAppsError>;
    /** What agents did, sent again whenever they do something. */
    readonly changes: () => Stream.Stream<ChittiCalendarChangeList, ChittiAppsError>;
  }
>()("chitti/chitti/ChittiCalendar") {}

const ChangeList = Schema.Array(ChittiCalendarChange);

/** With several Claude accounts, the one that says most about what is wrong. */
const TELLING: ReadonlyArray<ReadReason> = [
  "refused",
  "unreachable",
  "unsupported",
  "not_connected",
  "signed_out",
];

const refused = (detail: string, cause?: unknown) =>
  new ProviderAccountAppReadError({
    reason: "refused",
    detail,
    ...(cause === undefined ? {} : { cause }),
  });

const asked = <A, I>(
  read: Read,
  tool: string,
  sent: Readonly<Record<string, unknown>>,
  result: Schema.Codec<A, I>,
) =>
  read({ app: GOOGLE_CALENDAR, tool, arguments: sent }).pipe(
    Effect.flatMap((answer) =>
      Schema.decodeUnknownEffect(result)(answer).pipe(
        Effect.mapError((cause) =>
          refused(`${tool} answered in a way Chitti does not know.`, cause),
        ),
      ),
    ),
  );

/** Every page of a list. */
const pages = Effect.fn("ChittiCalendar.pages")(function* <
  A extends { readonly nextPageToken?: string | null },
>(page: (more: { readonly pageToken?: string }) => Effect.Effect<A, ProviderAccountAppReadError>) {
  const all: Array<A> = [];
  let pageToken: string | undefined;
  do {
    const next: A = yield* page(pageToken === undefined ? {} : { pageToken });
    all.push(next);
    pageToken = next.nextPageToken || undefined;
  } while (pageToken !== undefined && all.length < MOST_PAGES);
  return { all, cut: pageToken !== undefined };
});

/** What an agent asks for arrives in pieces, at first without the event. */
const hasEventId = (input: unknown) =>
  typeof input === "object" && input !== null && typeof Reflect.get(input, "eventId") === "string";

const readCalendar = Effect.fn("ChittiCalendar.readCalendar")(function* (
  read: Read,
  input: ChittiCalendarInput,
) {
  const lists = yield* pages((more) => asked(read, "list_calendars", more, GoogleCalendarList));
  const calendars = lists.all.flatMap((list) => list.calendars ?? []).slice(0, MOST_CALENDARS);
  const found = yield* Effect.forEach(
    calendars,
    (calendar) => {
      const name = calendar.summary?.trim() || calendar.id;
      return pages((more) =>
        asked(
          read,
          "list_events",
          {
            calendarId: calendar.id,
            startTime: input.from,
            endTime: input.to,
            orderBy: "startTime",
            pageSize: PAGE_SIZE,
            ...more,
          },
          GoogleEventPage,
        ),
      ).pipe(
        Effect.map(({ all, cut }) => ({
          info: {
            id: calendar.id,
            name,
            own: ["owner", "writer"].includes(all[0]?.accessRole ?? ""),
          },
          events: all
            .flatMap((page) => page.events ?? [])
            .flatMap((event) => readGoogleEvent(event, calendar.id) ?? []),
          unread: cut,
        })),
        // One calendar somebody stopped sharing must not hide the others.
        Effect.catchIf(
          ({ reason }) => reason === "refused",
          (cause) =>
            Effect.logWarning("One calendar could not be read.", { cause }).pipe(
              Effect.as({ info: { id: calendar.id, name, own: false }, events: [], unread: true }),
            ),
        ),
      );
    },
    { concurrency: 4 },
  );
  if (found.length > 0 && found.every(({ unread, events }) => unread && events.length === 0)) {
    return yield* refused("None of the calendars could be read.");
  }
  return {
    status: "ready",
    calendars: found.map(({ info }) => info),
    events: found.flatMap(({ events }) => events),
    unread: found.flatMap(({ info, unread }) => (unread ? [info.name] : [])),
  } as const;
});

const resultOf = (
  error: ProviderAccountAppReadError,
): Effect.Effect<ChittiCalendarResult, ChittiAppsError> => {
  switch (error.reason) {
    case "signed_out":
      return Effect.succeed({ status: "no_claude" });
    case "not_connected":
      return Effect.succeed({ status: "not_connected" });
    case "unsupported":
      return Effect.succeed({ status: "old_claude" });
    case "unreachable":
    case "refused":
      return Effect.fail(
        new ChittiAppsError({
          reason: "unreachable",
          message: "Google Calendar did not answer. Try again in a moment.",
          cause: error,
        }),
      );
  }
};

const make = Effect.gen(function* () {
  const core = yield* ChittiCore.ChittiCore;
  const providers = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const changed = yield* PubSub.sliding<void>(1);
  /** Titles of events an agent wants to cancel, because Google does not say it afterwards. */
  const titles = new Map<string, string>();

  const readers = providers.listInstances.pipe(
    Effect.map((instances) =>
      instances.flatMap(({ enabled, readAccountApp }) =>
        enabled && readAccountApp !== undefined ? [readAccountApp] : [],
      ),
    ),
  );

  const titleNow = Effect.fn("ChittiCalendar.titleNow")(function* (input: unknown) {
    if (typeof input !== "object" || input === null) return "";
    const eventId: unknown = Reflect.get(input, "eventId");
    const calendarId: unknown = Reflect.get(input, "calendarId");
    if (typeof eventId !== "string") return "";
    for (const read of yield* readers) {
      const title = yield* read({
        app: GOOGLE_CALENDAR,
        tool: "get_event",
        arguments: { eventId, ...(typeof calendarId === "string" ? { calendarId } : {}) },
      }).pipe(
        Effect.map((event) => readGoogleEvent(event, "")?.title ?? ""),
        Effect.orElseSucceed(() => ""),
      );
      if (title !== "") return title;
    }
    return "";
  });

  const note = Effect.fn("ChittiCalendar.note")(
    function* (item: Extract<OrchestrationV2TurnItem, { readonly type: "dynamic_tool" }>) {
      const kind = calendarChangeKind(item.toolName);
      if (kind === null) return;
      if (item.status !== "completed") {
        const over = item.status === "failed" || item.status === "cancelled";
        if (over) titles.delete(item.id);
        else if (kind === "cancelled" && hasEventId(item.input) && !titles.has(item.id)) {
          titles.set(item.id, "");
          const title = yield* titleNow(item.input);
          if (titles.has(item.id)) titles.set(item.id, title);
          const oldest = titles.keys().next();
          if (titles.size > WAITING_TITLES && !oldest.done) titles.delete(oldest.value);
        }
        return;
      }
      const sent = typeof item.input === "object" && item.input !== null ? item.input : {};
      const sentText = (name: string) => {
        const value: unknown = Reflect.get(sent, name);
        return typeof value === "string" ? value : "";
      };
      const answered = answeredEvent(item.output);
      // Without the event's own id it is still said that something was done.
      const eventId = answered?.id || sentText("eventId") || item.id;
      const title = answered?.title || sentText("summary") || (titles.get(item.id) ?? "");
      titles.delete(item.id);
      const thread = yield* threads.getThreadShell(item.threadId);
      const agentId = yield* ChittiCore.agentIn(core, thread?.projectId ?? null);
      yield* core.request(
        "calendarChanges.add",
        { id: item.id, eventId, agentId, kind, title },
        Schema.Null,
      );
      yield* PubSub.publish(changed, undefined);
    },
    // The change itself stands. Only who made it is not shown.
    Effect.ignoreCause({ log: true }),
  );

  yield* forkParked(
    threads.streamReactorEvents("withTurnItems").pipe(
      Stream.filterMap((event) =>
        event.type === "turn-item.updated" && event.payload.type === "dynamic_tool"
          ? Result.succeed(event.payload)
          : Result.failVoid,
      ),
      Stream.runForEach(note),
    ),
  );

  return ChittiCalendar.of({
    events: Effect.fn("ChittiCalendar.events")(function* (input) {
      const from = Date.parse(input.from);
      const to = Date.parse(input.to);
      if (!(from < to && to - from <= LONGEST_MS)) {
        return yield* new ChittiAppsError({
          reason: "invalid",
          message: "This is not a time the calendar can show.",
        });
      }
      const failures: Array<ProviderAccountAppReadError> = [];
      for (const read of yield* readers) {
        const result = yield* readCalendar(read, input).pipe(
          Effect.catch((error) => Effect.sync(() => void failures.push(error))),
        );
        if (result !== undefined) return result;
      }
      const telling = failures.toSorted(
        (left, right) => TELLING.indexOf(left.reason) - TELLING.indexOf(right.reason),
      )[0];
      return telling === undefined ? { status: "no_claude" } : yield* resultOf(telling);
    }),
    changes: () =>
      Stream.unwrap(
        Effect.gen(function* () {
          // Subscribe before reading so a change between the two is not lost.
          const subscription = yield* PubSub.subscribe(changed);
          const read = core.request("calendarChanges.list", {}, ChangeList).pipe(
            Effect.map((changes) => ({ changes })),
            Effect.mapError(
              (cause) =>
                new ChittiAppsError({
                  reason: "internal",
                  message: "Chitti could not reach its records. Try again.",
                  cause,
                }),
            ),
          );
          return Stream.concat(
            Stream.fromEffect(read),
            Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => read)),
          );
        }),
      ),
  });
});

export const layer = Layer.effect(ChittiCalendar, make);
