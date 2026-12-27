import type { ChittiRoomId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

type RoomDialog =
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly roomId: ChittiRoomId };

export const useRoomDialogStore = create<{ readonly dialog: RoomDialog | null }>(() => ({
  dialog: null,
}));

export const openCreateRoom = () => useRoomDialogStore.setState({ dialog: { kind: "create" } });
export const openEditRoom = (roomId: ChittiRoomId) =>
  useRoomDialogStore.setState({ dialog: { kind: "edit", roomId } });
export const closeRoomDialog = () => useRoomDialogStore.setState({ dialog: null });
