import type {
  ChittiPaymentStatus,
  ChittiCustomerSort,
  ChittiCustomerStage,
} from "@t3tools/contracts/chittiCrm";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { T, useGT, useLocale } from "gt-react";
import { DownloadIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { formatCount } from "@t3tools/shared/usageFormat";
import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useCrmSuggestions } from "~/state/chittiCrm";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { CrmDialogHost } from "./CrmDialogs";
import { openCrmDialog } from "./crmDialogStore";
import { CRM_TABS, type CrmTab } from "./crmSearch";
import { CustomerSheet } from "./CustomerSheet";
import { CustomersTab } from "./CustomersTab";
import { PaymentsTab } from "./PaymentsTab";
import { SuggestionsTab } from "./SuggestionsTab";
import { useCrmActions } from "./useCrmActions";

export interface CustomerView {
  readonly search: string;
  readonly stage: ChittiCustomerStage | undefined;
  readonly sort: ChittiCustomerSort;
}

export interface PaymentView {
  readonly search: string;
  readonly status: ChittiPaymentStatus | undefined;
}

export function CrmPage() {
  const gt = useGT();
  const locale = useLocale();
  const navigate = useNavigate();
  const { tab = "customers", customer } = useSearch({ from: "/_chat/crm" });
  const { suggestions } = useCrmSuggestions();
  const actions = useCrmActions();
  const [customers, setCustomers] = useState<CustomerView>({
    search: "",
    stage: undefined,
    sort: "recent",
  });
  const [payments, setPayments] = useState<PaymentView>({ search: "", status: undefined });
  const labels: Record<CrmTab, string> = {
    customers: gt`Customers`,
    payments: gt`Payments`,
    suggestions:
      suggestions.length === 0
        ? gt`Suggestions`
        : gt`Suggestions ${{ count: formatCount(suggestions.length, locale) }}`,
  };
  return (
    <SidebarInset
      {...workspaceAreaProps("crm", 1, gt`Customers`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <WorkspacePageContainer width="wide">
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h1 className="font-semibold text-2xl tracking-tight">
              <T>Customers</T>
            </h1>
            {tab === "suggestions" ? null : (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    void (tab === "customers"
                      ? actions?.exportCustomers(customers)
                      : actions?.exportPayments(payments))
                  }
                >
                  <DownloadIcon />
                  <T>Export</T>
                </Button>
                <Button
                  variant="accent"
                  onClick={() =>
                    openCrmDialog(
                      tab === "customers"
                        ? { kind: "customer", customer: null }
                        : { kind: "payment", payment: null, customer: null },
                    )
                  }
                >
                  <PlusIcon />
                  {tab === "customers" ? <T>New customer</T> : <T>New payment</T>}
                </Button>
              </div>
            )}
          </div>
          <ToggleGroup
            aria-label={gt`Section`}
            value={[tab]}
            onValueChange={([next]) => {
              if (next === undefined) return;
              void navigate({
                to: "/crm",
                search: { tab: next === "customers" ? undefined : (next as "payments") },
              });
            }}
          >
            {CRM_TABS.map((value) => (
              <Toggle key={value} value={value}>
                {labels[value]}
              </Toggle>
            ))}
          </ToggleGroup>
          {tab === "customers" ? (
            <CustomersTab view={customers} onViewChange={setCustomers} />
          ) : tab === "payments" ? (
            <PaymentsTab view={payments} onViewChange={setPayments} />
          ) : (
            <SuggestionsTab />
          )}
        </WorkspacePageContainer>
      </div>
      <CustomerSheet
        id={customer ?? null}
        onClose={() =>
          void navigate({ to: "/crm", search: { tab: tab === "customers" ? undefined : tab } })
        }
      />
      <CrmDialogHost />
    </SidebarInset>
  );
}
