import type { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";

export const CRM_TABS = ["customers", "payments", "suggestions"] as const;
export type CrmTab = (typeof CRM_TABS)[number];

export interface CrmSearch {
  readonly tab?: Exclude<CrmTab, "customers"> | undefined;
  /** The customer whose details are open. */
  readonly customer?: ChittiCustomerId | undefined;
}

// The router reads a bare `customer=42` as a number.
export const crmSearchFromUrl = (raw: Record<string, unknown>): CrmSearch => ({
  tab: raw.tab === "payments" || raw.tab === "suggestions" ? raw.tab : undefined,
  customer:
    typeof raw.customer === "string" || typeof raw.customer === "number"
      ? (String(raw.customer) as ChittiCustomerId)
      : undefined,
});
