import type { ChittiMailDraftId } from "@t3tools/contracts/baseSchemas";
import type { ChittiMailAccount, ChittiMailDraft } from "@t3tools/contracts/chittiMail";
import { create } from "zustand";

import type { MailProvider } from "./mailProviders";

export type EmailDialog =
  | { readonly kind: "accounts" }
  | { readonly kind: "connect" }
  | { readonly kind: "password"; readonly account: ChittiMailAccount }
  | { readonly kind: "disconnected"; readonly provider: MailProvider };

/** An email that is on its way. */
export interface Outgoing {
  readonly id: ChittiMailDraftId;
  readonly to: string;
  /** The drafts as they were when Send was pressed. They do not say yet how it went. */
  readonly before: unknown;
}

export const useEmailStore = create<{
  readonly dialog: EmailDialog | null;
  /** The newest draft that was started here, until the live list has it too. */
  readonly started: ChittiMailDraft | null;
  readonly outgoing: ReadonlyArray<Outgoing>;
}>(() => ({ dialog: null, started: null, outgoing: [] }));

export const openEmailDialog = (dialog: EmailDialog) => useEmailStore.setState({ dialog });
export const closeEmailDialog = () => useEmailStore.setState({ dialog: null });

export const addOutgoing = (outgoing: Outgoing) =>
  useEmailStore.setState((state) => ({
    outgoing: [...state.outgoing.filter(({ id }) => id !== outgoing.id), outgoing],
  }));
export const removeOutgoing = (id: ChittiMailDraftId) =>
  useEmailStore.setState((state) => ({
    outgoing: state.outgoing.filter((outgoing) => outgoing.id !== id),
  }));
