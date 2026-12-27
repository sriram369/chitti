import type { ChittiRoomId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

/** What the person typed in each room but has not sent, kept while they look elsewhere. */
export const useRoomDraftStore = create<Readonly<Record<ChittiRoomId, string>>>(() => ({}));

export const setRoomDraft = (id: ChittiRoomId, text: string) =>
  useRoomDraftStore.setState({ [id]: text });
