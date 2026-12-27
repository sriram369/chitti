import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiRoom } from "@t3tools/contracts/chittiRoom";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";

export function useRoomActions(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const quiet = { reportFailure: false };
  const archiveRoom = useAtomCommand(serverEnvironment.archiveChittiRoom, quiet);
  const restoreRoom = useAtomCommand(serverEnvironment.restoreChittiRoom, quiet);
  const stopRoom = useAtomCommand(serverEnvironment.stopChittiRoom, quiet);
  const continueRoom = useAtomCommand(serverEnvironment.continueChittiRoom, quiet);

  /** Tells the person when a command failed. Returns whether it worked. */
  const settled = (
    result: Awaited<ReturnType<typeof archiveRoom>> | Awaited<ReturnType<typeof stopRoom>>,
    title: string,
  ) => {
    if (result._tag === "Success") return true;
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
    return false;
  };
  const goTo = (room: ChittiRoom) =>
    void navigate({ to: "/rooms/$roomId", params: { roomId: room.id } });

  return {
    open: goTo,
    archive: async (room: ChittiRoom, { leavePage }: { readonly leavePage: boolean }) => {
      const result = await archiveRoom({ environmentId, input: { id: room.id } });
      const worked = settled(result, gt`Could not archive ${{ name: room.name }}`);
      if (worked && leavePage) void navigate({ to: "/agents" });
    },
    restore: async (room: ChittiRoom) => {
      const result = await restoreRoom({ environmentId, input: { id: room.id } });
      if (settled(result, gt`Could not restore ${{ name: room.name }}`)) goTo(room);
    },
    stop: async (room: ChittiRoom) => {
      const result = await stopRoom({ environmentId, input: { id: room.id } });
      settled(result, gt`Could not stop ${{ name: room.name }}`);
    },
    goOn: async (room: ChittiRoom) => {
      const result = await continueRoom({ environmentId, input: { id: room.id } });
      settled(result, gt`The agents could not go on`);
    },
  };
}
