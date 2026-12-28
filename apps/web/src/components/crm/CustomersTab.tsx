import {
  CHITTI_CRM_PAGE_MAX_LENGTH,
  CHITTI_CUSTOMER_STAGES,
  type ChittiCustomerSort,
  type ChittiCustomerStage,
} from "@t3tools/contracts/chittiCrm";
import { formatCount } from "@t3tools/shared/usageFormat";
import { Link } from "@tanstack/react-router";
import { msg, T, useGT, useLocale, useMessages } from "gt-react";
import { ContactRoundIcon } from "lucide-react";
import { useState } from "react";

import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { useCrmCustomers } from "~/state/chittiCrm";
import { useDebouncedValue } from "~/state/queries";
import { Button } from "../ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../ui/empty";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { formatDay, localDay } from "./crm.logic";
import { openCrmDialog } from "./crmDialogStore";
import { STAGE_LABELS } from "./crmLabels";
import { CRM_PAGE_LENGTH, CrmListCard, CrmSearchInput } from "./CrmList";
import type { CustomerView } from "./CrmPage";

const SORT_LABELS: Record<ChittiCustomerSort, string> = {
  recent: msg("Newest changes"),
  name: msg("Name"),
  nextStep: msg("Next step"),
};
const SORTS = ["recent", "name", "nextStep"] as const;

export function CustomersTab({
  view,
  onViewChange,
}: {
  readonly view: CustomerView;
  readonly onViewChange: (view: CustomerView) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const today = localDay(useMinuteTimestamp());
  const [limit, setLimit] = useState(CRM_PAGE_LENGTH);
  const search = useDebouncedValue(view.search, 150);
  const { data, error, refresh } = useCrmCustomers({ ...view, search, limit });
  const counts = data?.counts;
  const all =
    counts === undefined ? 0 : counts.lead + counts.talking + counts.customer + counts.past;
  const matching = counts === undefined || view.stage === undefined ? all : counts[view.stage];
  const narrowed = search.trim() !== "" || view.stage !== undefined;
  const change = (next: Partial<CustomerView>) => {
    setLimit(CRM_PAGE_LENGTH);
    onViewChange({ ...view, ...next });
  };
  const stageLabel = (label: string, count: number) => (
    <>
      {label}
      {counts === undefined ? null : (
        <span className="text-muted-foreground tabular-nums">{formatCount(count, locale)}</span>
      )}
    </>
  );
  const nothingYet = data !== null && all === 0 && !narrowed;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {nothingYet ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CrmSearchInput
            label={gt`Search customers`}
            value={view.search}
            onChange={(value) => change({ search: value })}
          />
          <div className="max-w-full overflow-x-auto">
            <ToggleGroup
              aria-label={gt({ context: "how far along a customer is" })`Stage`}
              value={[view.stage ?? "all"]}
              onValueChange={([next]) => {
                if (next === undefined) return;
                change({ stage: next === "all" ? undefined : (next as ChittiCustomerStage) });
              }}
            >
              <Toggle value="all">{stageLabel(gt`All`, all)}</Toggle>
              {CHITTI_CUSTOMER_STAGES.map((stage) => (
                <Toggle key={stage} value={stage}>
                  {stageLabel(m(STAGE_LABELS[stage]), counts?.[stage] ?? 0)}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
          <Select
            value={view.sort}
            onValueChange={(sort) => {
              if (sort !== null) change({ sort });
            }}
          >
            <SelectTrigger
              size="compact"
              variant="ghost"
              aria-label={gt`Sort by`}
              className="sm:ms-auto"
            >
              <SelectValue>{m(SORT_LABELS[view.sort])}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {SORTS.map((sort) => (
                <SelectItem key={sort} value={sort}>
                  {m(SORT_LABELS[sort])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      )}
      <CrmListCard
        loading={data === null}
        error={error}
        onRetry={refresh}
        more={
          data !== null &&
          matching > data.customers.length &&
          data.customers.length < CHITTI_CRM_PAGE_MAX_LENGTH
        }
        onMore={() => setLimit(Math.min(limit + CRM_PAGE_LENGTH, CHITTI_CRM_PAGE_MAX_LENGTH))}
        empty={
          data === null || data.customers.length > 0 ? null : narrowed ? (
            <p className="p-2 text-muted-foreground text-sm">
              <T>No customer matches.</T>
            </p>
          ) : (
            <Empty size="compact">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ContactRoundIcon />
                </EmptyMedia>
                <EmptyTitle>
                  <T>No customers yet</T>
                </EmptyTitle>
                <EmptyDescription>
                  <T>
                    Add your first one, or ask an agent to find some. What agents suggest waits
                    under Suggestions until you accept it.
                  </T>
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="outline"
                  onClick={() => openCrmDialog({ kind: "customer", customer: null })}
                >
                  <T>New customer</T>
                </Button>
              </EmptyContent>
            </Empty>
          )
        }
      >
        <Table layout="fixed">
          <TableHeader>
            <TableRow>
              <TableHead>
                <T>Name</T>
              </TableHead>
              <TableHead className="w-24">
                <T context="how far along a customer is">Stage</T>
              </TableHead>
              <TableHead className="hidden sm:table-cell">
                <T>Next step</T>
              </TableHead>
              <TableHead className="hidden lg:table-cell">
                <T>Email</T>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.customers.map((customer) => (
              <TableRow key={customer.id} className="relative">
                <TableCell>
                  <Link
                    to="/crm"
                    search={{ customer: customer.id }}
                    className="block truncate font-medium text-sm outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                    dir="auto"
                  >
                    {customer.name}
                  </Link>
                  <span className="block truncate text-muted-foreground" dir="auto">
                    {customer.company || " "}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="text-muted-foreground">{m(STAGE_LABELS[customer.stage])}</span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <span className="block truncate" dir="auto">
                    {customer.nextStep}
                  </span>
                  {customer.nextStepOn === "" ? null : (
                    <span
                      className={
                        customer.nextStepOn < today
                          ? "block text-warning-foreground"
                          : "block text-muted-foreground"
                      }
                    >
                      {formatDay(customer.nextStepOn, locale)}
                    </span>
                  )}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <span className="block truncate text-muted-foreground">{customer.email}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CrmListCard>
    </div>
  );
}
