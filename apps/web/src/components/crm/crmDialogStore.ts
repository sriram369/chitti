import type { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";
import type { ChittiCustomer, ChittiPayment } from "@t3tools/contracts/chittiCrm";
import { create } from "zustand";

export type CrmDialog =
  /** Null makes a new customer. */
  | { readonly kind: "customer"; readonly customer: ChittiCustomer | null }
  | {
      readonly kind: "payment";
      /** Null makes a new payment. */
      readonly payment: ChittiPayment | null;
      /** Who it is for, when that is already clear. */
      readonly customer: { readonly id: ChittiCustomerId; readonly name: string } | null;
    };

export const useCrmDialogStore = create<{ readonly dialog: CrmDialog | null }>(() => ({
  dialog: null,
}));

export const openCrmDialog = (dialog: CrmDialog) => useCrmDialogStore.setState({ dialog });
export const closeCrmDialog = () => useCrmDialogStore.setState({ dialog: null });
