import { CHITTI_CRM_PAGE_MAX_LENGTH, type ChittiPaymentStatus } from "@t3tools/contracts/chittiCrm";
import { formatMoney } from "@t3tools/shared/money";
import { Link } from "@tanstack/react-router";
import { T, useGT, useLocale } from "gt-react";
import { ReceiptTextIcon } from "lucide-react";
import { useState } from "react";

import { useCrmPayments } from "~/state/chittiCrm";
import { useDebouncedValue } from "~/state/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { CRM_PAGE_LENGTH, CrmListCard, CrmSearchInput } from "./CrmList";
import type { PaymentView } from "./CrmPage";
import { PaymentDay, PaymentMenu } from "./PaymentParts";

export function PaymentsTab({
  view,
  onViewChange,
}: {
  readonly view: PaymentView;
  readonly onViewChange: (view: PaymentView) => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const [limit, setLimit] = useState(CRM_PAGE_LENGTH);
  const search = useDebouncedValue(view.search, 150);
  const { data, error, refresh } = useCrmPayments({ ...view, search, limit });
  const change = (next: Partial<PaymentView>) => {
    setLimit(CRM_PAGE_LENGTH);
    onViewChange({ ...view, ...next });
  };
  const narrowed = search.trim() !== "" || view.status !== undefined;
  const nothingYet = data !== null && data.count === 0 && !narrowed;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {nothingYet ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CrmSearchInput
            label={gt`Search payments`}
            value={view.search}
            onChange={(value) => change({ search: value })}
          />
          <ToggleGroup
            aria-label={gt({ context: "whether a payment is due or paid" })`Status`}
            value={[view.status ?? "all"]}
            onValueChange={([next]) => {
              if (next === undefined) return;
              change({ status: next === "all" ? undefined : (next as ChittiPaymentStatus) });
            }}
          >
            <Toggle value="all">
              <T>All</T>
            </Toggle>
            <Toggle value="due">
              <T context="a payment that is still owed">Due</T>
            </Toggle>
            <Toggle value="paid">
              <T context="a payment that was made">Paid</T>
            </Toggle>
          </ToggleGroup>
        </div>
      )}
      {data === null || data.totals.length === 0 ? null : (
        <dl className="grid grid-cols-2 gap-4">
          {view.status === "paid" ? null : (
            <TotalTile
              label={gt({ context: "money customers still owe" })`Due`}
              amounts={data.totals.flatMap(({ currency, due }) =>
                due === 0 ? [] : [formatMoney(due, currency, locale)],
              )}
            />
          )}
          {view.status === "due" ? null : (
            <TotalTile
              label={gt({ context: "money customers have paid" })`Paid`}
              amounts={data.totals.flatMap(({ currency, paid }) =>
                paid === 0 ? [] : [formatMoney(paid, currency, locale)],
              )}
            />
          )}
        </dl>
      )}
      <CrmListCard
        loading={data === null}
        error={error}
        onRetry={refresh}
        more={
          data !== null &&
          data.count > data.payments.length &&
          data.payments.length < CHITTI_CRM_PAGE_MAX_LENGTH
        }
        onMore={() => setLimit(Math.min(limit + CRM_PAGE_LENGTH, CHITTI_CRM_PAGE_MAX_LENGTH))}
        empty={
          data === null || data.payments.length > 0 ? null : narrowed ? (
            <p className="p-2 text-muted-foreground text-sm">
              <T>No payment matches.</T>
            </p>
          ) : (
            <Empty size="compact">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ReceiptTextIcon />
                </EmptyMedia>
                <EmptyTitle>
                  <T>No payments yet</T>
                </EmptyTitle>
                <EmptyDescription>
                  <T>Write down what customers owe and what they paid. No money moves here.</T>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )
        }
      >
        <Table layout="fixed">
          <TableHeader>
            <TableRow>
              <TableHead>
                <T>Payment</T>
              </TableHead>
              <TableHead className="hidden w-36 sm:table-cell">
                <T>Date</T>
              </TableHead>
              <TableHead className="w-28 text-right sm:w-36">
                <T>Amount</T>
              </TableHead>
              <TableHead className="w-11">
                <span className="sr-only">
                  <T>Actions</T>
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.payments.map((payment) => (
              <TableRow key={payment.id} className="relative">
                <TableCell>
                  <Link
                    to="/crm"
                    search={{ tab: "payments", customer: payment.customerId }}
                    className="block truncate font-medium text-sm outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                    dir="auto"
                  >
                    {payment.customerName}
                  </Link>
                  <span className="block truncate text-muted-foreground" dir="auto">
                    {payment.description}
                  </span>
                  <span className="block truncate sm:hidden">
                    <PaymentDay payment={payment} />
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <PaymentDay payment={payment} />
                </TableCell>
                <TableCell className="text-right">
                  <span className="block truncate text-sm tabular-nums">
                    {formatMoney(payment.amount, payment.currency, locale)}
                  </span>
                </TableCell>
                <TableCell className="relative">
                  <PaymentMenu payment={payment} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CrmListCard>
    </div>
  );
}

function TotalTile({
  label,
  amounts,
}: {
  readonly label: string;
  /** One for each currency. */
  readonly amounts: ReadonlyArray<string>;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-3xl bg-card p-5 shadow-sm/5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="flex flex-wrap gap-x-4 font-semibold text-2xl tracking-tight wrap-anywhere">
        {amounts.length === 0 ? "-" : amounts.map((amount) => <span key={amount}>{amount}</span>)}
      </dd>
    </div>
  );
}
