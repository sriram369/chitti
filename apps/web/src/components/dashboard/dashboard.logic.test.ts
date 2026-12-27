import {
  ChittiAgentId,
  ChittiRoomId,
  EnvironmentId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { ChittiRoom, ChittiRoomMessage } from "@t3tools/contracts/chittiRoom";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import { readDashboard } from "./dashboard.logic";

const environmentId = EnvironmentId.make("here");
const agentId = ChittiAgentId.make("maya");
const now = "2026-12-27T12:00:00.000Z";
const at = (iso: string) => DateTime.makeUnsafe(iso);

type Source = Parameters<typeof presentThreadShell>[1];

const thread = (id: string, source: Partial<Source>) =>
  presentThreadShell(environmentId, {
    ...makeThreadFixture({ id: ThreadId.make(id) }).source,
    latestRunId: RunId.make(`run-${id}`),
    ...source,
  });

const completed = (id: string, completedAt: string) =>
  thread(id, { status: "completed", latestRunCompletedAt: at(completedAt) });

const room = (
  id: string,
  kind: ChittiRoomMessage["kind"],
  rest: Partial<ChittiRoom> = {},
): ChittiRoom => ({
  id: ChittiRoomId.make(id),
  name: id,
  replyLimit: 6,
  members: [{ agentId, threadId: ThreadId.make(`${id}-maya`) }],
  lastMessage: { seq: 3, kind, agentId, text: "", createdAt: Date.parse(now) - 1_000 },
  unread: 1,
  createdAt: 0,
  archivedAt: null,
  speaking: null,
  waiting: [],
  ...rest,
});

const read = (
  threads: ReadonlyArray<ReturnType<typeof thread>>,
  rooms: ReadonlyArray<ChittiRoom> = [],
) => {
  const { waiting, working, finished } = readDashboard({
    threads,
    delegatedUnderParent: new Set(),
    rooms,
    roomsEnvironmentId: environmentId,
    now,
  });
  const name = (chat: (typeof finished)[number]) => chat.thread?.id ?? chat.room?.id;
  return {
    waiting: waiting.map((chat) => [chat.kind, name(chat)]),
    working: working.map(name),
    finished: finished.map(name),
  };
};

it("lists a request until it is answered, oldest first, and a failure until it is seen", () => {
  const asks = (id: string, createdAt: string) =>
    thread(id, {
      status: "waiting",
      pendingRuntimeRequest: {
        id: `request-${id}` as never,
        kind: "command",
        createdAt: at(createdAt),
      },
      lastVisitedAt: at(now),
    });
  const failed = (id: string, lastVisitedAt: string) =>
    thread(id, {
      status: "failed",
      latestRunCompletedAt: at("2026-12-27T09:00:00.000Z"),
      lastVisitedAt: at(lastVisitedAt),
    });
  expect(
    read([
      asks("asked-later", "2026-12-27T11:00:00.000Z"),
      asks("asked-first", "2026-12-27T08:00:00.000Z"),
      failed("not-seen", "2026-12-27T08:00:00.000Z"),
      failed("seen", "2026-12-27T10:00:00.000Z"),
    ]).waiting,
  ).toEqual([
    ["request", "asked-first"],
    ["failed", "not-seen"],
    ["request", "asked-later"],
  ]);
});

it("counts a chat as finished for seven days, and not while it works again or is put away", () => {
  const shown = read([
    completed("today", "2026-12-27T10:00:00.000Z"),
    completed("last-week", "2026-12-21T10:00:00.000Z"),
    completed("older", "2026-12-20T10:00:00.000Z"),
    thread("busy", { status: "running" }),
    { ...completed("archived", "2026-12-27T10:00:00.000Z"), archivedAt: now },
  ]);
  expect(shown).toEqual({ waiting: [], working: ["busy"], finished: ["today", "last-week"] });
});

it("shows a meeting room once, and its agent when that agent needs an answer", () => {
  const speaking = { speaking: agentId };
  const shown = read(
    [
      completed("done-maya", "2026-12-27T10:00:00.000Z"),
      thread("talking-maya", { status: "running" }),
      thread("asking-maya", {
        status: "waiting",
        pendingRuntimeRequest: { id: "request" as never, kind: "command", createdAt: at(now) },
      }),
    ],
    [
      room("done", "agent"),
      room("talking", "user", speaking),
      room("asking", "user", speaking),
      room("paused", "limit"),
      room("paused-seen", "limit", { unread: 0 }),
      room("gone-on", "limit", speaking),
    ],
  );
  expect(shown).toEqual({
    waiting: [
      ["paused", "paused"],
      ["request", "asking-maya"],
    ],
    working: ["talking", "gone-on"],
    finished: ["done"],
  });
});
