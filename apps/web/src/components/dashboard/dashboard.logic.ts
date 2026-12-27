import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiRoom } from "@t3tools/contracts/chittiRoom";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  resolveThreadListRowStatus,
  resolveThreadRequest,
} from "@t3tools/client-runtime/state/thread-status";
import {
  effectiveSnoozed,
  hasUnseenRunFailure,
} from "@t3tools/client-runtime/state/thread-settled";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import * as DateTime from "effect/DateTime";

const FINISHED_WITHIN_MS = 7 * 24 * 60 * 60 * 1_000;

interface ThreadItem {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  /** When it began to wait, started or finished, as an ISO time. */
  readonly at: string;
  readonly thread: EnvironmentThreadShell;
  /** The meeting room this thread speaks in, if it is one of a room's. */
  readonly room: ChittiRoom | null;
}

interface RoomItem {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly at: string;
  readonly thread: null;
  readonly room: ChittiRoom;
}

export type DashboardChat = ThreadItem | RoomItem;

export type DashboardWaiting =
  /** The agent cannot go on without an answer. */
  | (ThreadItem & {
      readonly kind: "request";
      readonly request: NonNullable<ReturnType<typeof resolveThreadRequest>>;
    })
  /** It ended without a result, and nobody has looked yet. */
  | (DashboardChat & { readonly kind: "failed"; readonly reason: string | null })
  /** The agents in a room used up their replies, and nobody has looked yet. */
  | (RoomItem & { readonly kind: "paused" });

export interface Dashboard {
  /** Oldest first: what has waited longest is what to answer next. */
  readonly waiting: ReadonlyArray<DashboardWaiting>;
  readonly working: ReadonlyArray<DashboardChat>;
  /** Newest first, one entry for each chat. */
  readonly finished: ReadonlyArray<DashboardChat>;
}

const requestedAt = ({ source, pendingUserInputAt, updatedAt }: EnvironmentThreadShell) =>
  source.pendingRuntimeRequest
    ? DateTime.formatIso(source.pendingRuntimeRequest.createdAt)
    : (pendingUserInputAt ?? updatedAt);

/** What every chat is doing, sorted into what the person has to know about it. */
export function readDashboard({
  threads,
  delegatedUnderParent,
  rooms,
  roomsEnvironmentId,
  now,
}: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly rooms: ReadonlyArray<ChittiRoom>;
  readonly roomsEnvironmentId: EnvironmentId | null;
  readonly now: string;
}): Dashboard {
  const waiting: DashboardWaiting[] = [];
  const working: DashboardChat[] = [];
  const finished: DashboardChat[] = [];
  const finishedSince = Date.parse(now) - FINISHED_WITHIN_MS;
  const roomOfThread = new Map(
    rooms.flatMap((room) =>
      room.members.flatMap(({ threadId }) =>
        threadId === null ? [] : [[threadId, room] as const],
      ),
    ),
  );

  for (const thread of threads) {
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    if (
      thread.archivedAt !== null ||
      thread.deletedAt !== null ||
      effectiveSnoozed(thread, { now }) ||
      isShownUnderParent(ref, thread.lineage, delegatedUnderParent)
    ) {
      continue;
    }
    const room =
      thread.environmentId === roomsEnvironmentId ? (roomOfThread.get(thread.id) ?? null) : null;
    const item = { key: threadKey(ref), environmentId: thread.environmentId, thread, room };
    const request = resolveThreadRequest(thread);
    if (request !== null) {
      waiting.push({ ...item, kind: "request", request, at: requestedAt(thread) });
      continue;
    }
    // A room says itself who works in it and how it ended.
    if (room !== null) continue;
    const { latestRun, runtime } = thread;
    switch (resolveThreadListRowStatus(thread)) {
      case "preparing":
      case "working":
      case "waiting":
      case "connecting":
      case "reconnecting":
      case "offline": {
        const at = runtime?.activityStartedAt ?? latestRun?.startedAt ?? thread.updatedAt;
        working.push({ ...item, at });
        break;
      }
      case "failed":
      case "limited":
        if (latestRun?.status !== "failed" || hasUnseenRunFailure(thread)) {
          const at = latestRun?.completedAt ?? thread.updatedAt;
          waiting.push({ ...item, kind: "failed", reason: runtime?.lastError ?? null, at });
        }
        break;
      default: {
        // A scheduled check that had nothing to say is not a result.
        const at = latestRun?.status === "completed" ? latestRun.completedAt : null;
        if (at === null || thread.source.latestRunQuiet === true) break;
        if (Date.parse(at) >= finishedSince) finished.push({ ...item, at });
      }
    }
  }

  for (const room of rooms) {
    const last = room.lastMessage;
    if (last === null || roomsEnvironmentId === null) continue;
    const item: RoomItem = {
      key: `room:${room.id}`,
      environmentId: roomsEnvironmentId,
      at: new Date(last.createdAt).toISOString(),
      thread: null,
      room,
    };
    if (room.speaking !== null || room.waiting.length > 0) {
      if (!waiting.some((other) => other.room?.id === room.id)) working.push(item);
    } else if (last.kind === "limit" && room.unread > 0) {
      waiting.push({ ...item, kind: "paused" });
    } else if (last.kind === "failed" && room.unread > 0) {
      waiting.push({ ...item, kind: "failed", reason: last.text });
    } else if (last.kind === "agent" && last.createdAt >= finishedSince) {
      finished.push(item);
    }
  }

  const byTime = (a: { readonly at: string }, b: { readonly at: string }) =>
    Date.parse(a.at) - Date.parse(b.at);
  return {
    waiting: waiting.toSorted(byTime),
    working: working.toSorted(byTime),
    finished: finished.toSorted((a, b) => byTime(b, a)),
  };
}
