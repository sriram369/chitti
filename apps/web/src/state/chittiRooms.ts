import { useAtomValue } from "@effect/atom-react";
import type { ChittiRoomId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiRoom } from "@t3tools/contracts/chittiRoom";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { useEnvironmentQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_ROOMS: ReadonlyArray<ChittiRoom> = [];

/** Meeting rooms live beside the agents, on the computer this app belongs to. */
export function useChittiRooms() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null ? null : serverEnvironment.chittiRoomsLive({ environmentId, input: {} }),
  );
  const all: ReadonlyArray<ChittiRoom> | null = query.data?.rooms ?? null;
  return {
    environmentId,
    /** Null until the first list arrives. */
    all,
    active: all?.filter((room) => room.archivedAt === null) ?? NO_ROOMS,
    archived: all?.filter((room) => room.archivedAt !== null) ?? NO_ROOMS,
    error: query.error,
    refresh: query.refresh,
  };
}

/** The newest messages of one room, sent again whenever one is added. */
export function useChittiRoomMessages(environmentId: EnvironmentId, id: ChittiRoomId) {
  return useEnvironmentQuery(
    serverEnvironment.chittiRoomMessagesLive({ environmentId, input: { id } }),
  );
}
