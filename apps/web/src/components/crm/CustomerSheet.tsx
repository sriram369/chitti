import type { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";
import {
  CHITTI_CUSTOMER_STAGES,
  type ChittiCustomerDetail,
  type ChittiSuggestion,
} from "@t3tools/contracts/chittiCrm";
import { formatMoney } from "@t3tools/shared/money";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { useCrmCustomer, useCrmSuggestions } from "~/state/chittiCrm";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { formatDay, localDay } from "./crm.logic";
import { openCrmDialog } from "./crmDialogStore";
import { STAGE_LABELS } from "./crmLabels";
import { PaymentDay, PaymentMenu } from "./PaymentParts";
import { SuggestionItem } from "./SuggestionItem";
import { useCrmActions } from "./useCrmActions";

export function CustomerSheet({
  id,
  onClose,
}: {
  /** Null while it is closed. */
  readonly id: ChittiCustomerId | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { data, error } = useCrmCustomer(id);
  const { suggestions } = useCrmSuggestions();
  return (
    <Sheet
      open={id !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetPopup variant="inset">
        {error === null && data !== null ? (
          <CustomerDetails
            {...data}
            suggestions={suggestions.filter(({ customer }) => customer?.id === id)}
            onDeleted={onClose}
          />
        ) : (
          <SheetHeader>
            <SheetTitle>
              <T>Customer</T>
            </SheetTitle>
            {error === null ? (
              <div role="status" aria-label={gt`Loading`} className="flex flex-col gap-3">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-5 w-2/3" />
              </div>
            ) : (
              <SheetDescription>{error}</SheetDescription>
            )}
          </SheetHeader>
        )}
      </SheetPopup>
    </Sheet>
  );
}

function Section({
  title,
  action,
  children,
}: {
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h3 id={titleId} className="font-semibold text-sm">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function CustomerDetails({
  customer,
  payments,
  suggestions,
  onDeleted,
}: ChittiCustomerDetail & {
  readonly suggestions: ReadonlyArray<ChittiSuggestion>;
  readonly onDeleted: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const today = localDay(useMinuteTimestamp());
  const actions = useCrmActions();
  const remove = async () => {
    if ((await actions?.deleteCustomer(customer)) === true) onDeleted();
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle className="me-8 wrap-anywhere" dir="auto">
          {customer.name}
        </SheetTitle>
        {customer.company === "" ? null : (
          <SheetDescription dir="auto">{customer.company}</SheetDescription>
        )}
        <div className="flex items-center gap-2 pt-1">
          <Select
            value={customer.stage}
            onValueChange={(stage) => {
              if (stage !== null && stage !== customer.stage) {
                void actions?.setStage(customer, stage);
              }
            }}
          >
            <div className="grid w-36 grid-cols-1">
              <SelectTrigger
                size="sm"
                aria-label={gt({ context: "how far along a customer is" })`Stage`}
              >
                <SelectValue>{m(STAGE_LABELS[customer.stage])}</SelectValue>
              </SelectTrigger>
            </div>
            <SelectPopup>
              {CHITTI_CUSTOMER_STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {m(STAGE_LABELS[stage])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Button
            size="sm"
            variant="outline"
            onClick={() => openCrmDialog({ kind: "customer", customer })}
          >
            <T>Edit</T>
          </Button>
          <Menu>
            <MenuTrigger
              render={<Button size="icon-sm" variant="ghost-muted" aria-label={gt`More actions`} />}
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem variant="destructive" onClick={() => void remove()}>
                <T>Delete customer</T>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </SheetHeader>
      <ScrollArea scrollFade className="min-h-0 flex-1">
        <div className="flex flex-col gap-6 px-6 pt-2 pb-6 text-sm">
          {suggestions.length === 0 ? null : (
            <Section title={<T>Suggestions</T>}>
              <ul className="flex flex-col gap-4">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.id}>
                    <SuggestionItem suggestion={suggestion} />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {customer.email === "" && customer.phone === "" ? null : (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
              {customer.email === "" ? null : (
                <>
                  <dt className="text-muted-foreground">
                    <T>Email</T>
                  </dt>
                  <dd className="select-text wrap-anywhere">{customer.email}</dd>
                </>
              )}
              {customer.phone === "" ? null : (
                <>
                  <dt className="text-muted-foreground">
                    <T>Phone</T>
                  </dt>
                  <dd className="select-text wrap-anywhere">{customer.phone}</dd>
                </>
              )}
            </dl>
          )}
          {customer.nextStep === "" && customer.nextStepOn === "" ? null : (
            <Section title={<T>Next step</T>}>
              {customer.nextStep === "" ? null : (
                <p className="wrap-anywhere" dir="auto">
                  {customer.nextStep}
                </p>
              )}
              {customer.nextStepOn === "" ? null : (
                <p
                  className={
                    customer.nextStepOn < today
                      ? "text-warning-foreground"
                      : "text-muted-foreground"
                  }
                >
                  {formatDay(customer.nextStepOn, locale)}
                </p>
              )}
            </Section>
          )}
          {customer.notes === "" ? null : (
            <Section title={<T>Notes</T>}>
              <p className="select-text whitespace-pre-wrap wrap-anywhere" dir="auto">
                {customer.notes}
              </p>
            </Section>
          )}
          <Section
            title={<T>Payments</T>}
            action={
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`New payment`}
                onClick={() => openCrmDialog({ kind: "payment", payment: null, customer })}
              >
                <PlusIcon />
              </Button>
            }
          >
            {payments.length === 0 ? (
              <p className="text-muted-foreground">
                <T>No payments yet.</T>
              </p>
            ) : (
              <ul className="flex flex-col">
                {payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex min-w-0 items-center gap-3 border-border border-t py-2.5 first:border-t-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate" dir="auto">
                        {payment.description}
                      </p>
                      <p className="truncate text-xs">
                        <PaymentDay payment={payment} />
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums">
                      {formatMoney(payment.amount, payment.currency, locale)}
                    </span>
                    <PaymentMenu payment={payment} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </ScrollArea>
    </>
  );
}
