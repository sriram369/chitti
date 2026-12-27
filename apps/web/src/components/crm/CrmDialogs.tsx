import { useAtomValue } from "@effect/atom-react";
import type { ChittiCustomerId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  CHITTI_CUSTOMER_EMAIL_MAX_LENGTH,
  CHITTI_CUSTOMER_NAME_MAX_LENGTH,
  CHITTI_CUSTOMER_NEXT_STEP_MAX_LENGTH,
  CHITTI_CUSTOMER_NOTES_MAX_LENGTH,
  CHITTI_CUSTOMER_PHONE_MAX_LENGTH,
  CHITTI_CUSTOMER_STAGES,
  CHITTI_PAYMENT_DESCRIPTION_MAX_LENGTH,
  type ChittiCustomer,
  type ChittiPayment,
} from "@t3tools/contracts/chittiCrm";
import { plainMoney } from "@t3tools/shared/money";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { type FormEvent, useState } from "react";

import { useCrmCustomers, useCrmPayments } from "~/state/chittiCrm";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useDebouncedValue } from "~/state/queries";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { FormError, FormField, FormFooter, useFormSave } from "../DialogForm";
import { Button } from "../ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../ui/combobox";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  changedFields,
  type CustomerDraft,
  localDay,
  type PaymentDraft,
  readPaymentDraft,
} from "./crm.logic";
import { closeCrmDialog, type CrmDialog, useCrmDialogStore } from "./crmDialogStore";
import { STAGE_LABELS } from "./crmLabels";

export function CrmDialogHost() {
  const dialog = useCrmDialogStore((state) => state.dialog);
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return (
    <Dialog
      open={dialog !== null && environmentId !== null}
      onOpenChange={(open) => {
        if (!open) closeCrmDialog();
      }}
    >
      <DialogPopup>
        {dialog === null || environmentId === null ? null : dialog.kind === "customer" ? (
          <CustomerForm environmentId={environmentId} customer={dialog.customer} />
        ) : (
          <PaymentForm environmentId={environmentId} {...dialog} />
        )}
      </DialogPopup>
    </Dialog>
  );
}

const NEW_CUSTOMER: CustomerDraft = {
  name: "",
  company: "",
  email: "",
  phone: "",
  stage: "lead",
  nextStep: "",
  nextStepOn: "",
  notes: "",
};

function CustomerForm({
  environmentId,
  customer,
}: {
  readonly environmentId: EnvironmentId;
  /** The customer to change, or null to add one. */
  readonly customer: ChittiCustomer | null;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const quiet = { reportFailure: false };
  const createCustomer = useAtomCommand(serverEnvironment.chittiCrmCreateCustomer, quiet);
  const updateCustomer = useAtomCommand(serverEnvironment.chittiCrmUpdateCustomer, quiet);
  const [fields, setFields] = useState<CustomerDraft>(customer ?? NEW_CUSTOMER);
  const { saving, error, save } = useFormSave(closeCrmDialog);
  const set = (next: Partial<CustomerDraft>) => setFields({ ...fields, ...next });
  const complete = fields.name.trim() !== "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !complete) return;
    const input = changedFields(customer ?? NEW_CUSTOMER, fields);
    if (customer !== null) {
      await save(() =>
        updateCustomer({ environmentId, input: { id: customer.id, changes: input } }),
      );
      return;
    }
    const created = await save(() => createCustomer({ environmentId, input }));
    if (created !== null) void navigate({ to: "/crm", search: { customer: created.id } });
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>{customer === null ? <T>New customer</T> : customer.name}</DialogTitle>
        <DialogDescription>
          <T>Only the name is needed. The rest can wait.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="customer-name" label={<T>Name</T>}>
            <Input
              id="customer-name"
              autoComplete="off"
              maxLength={CHITTI_CUSTOMER_NAME_MAX_LENGTH}
              placeholder={gt({ context: "example of a customer's name" })`Priya Raman`}
              value={fields.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </FormField>
          <FormField id="customer-company" label={<T>Company</T>}>
            <Input
              id="customer-company"
              autoComplete="off"
              maxLength={CHITTI_CUSTOMER_NAME_MAX_LENGTH}
              value={fields.company}
              onChange={(event) => set({ company: event.target.value })}
            />
          </FormField>
          <FormField id="customer-email" label={<T>Email</T>}>
            <Input
              id="customer-email"
              // The server checks it, and says why in the app's own words.
              inputMode="email"
              autoComplete="off"
              maxLength={CHITTI_CUSTOMER_EMAIL_MAX_LENGTH}
              value={fields.email}
              onChange={(event) => set({ email: event.target.value })}
            />
          </FormField>
          <FormField id="customer-phone" label={<T>Phone</T>}>
            <Input
              id="customer-phone"
              inputMode="tel"
              autoComplete="off"
              maxLength={CHITTI_CUSTOMER_PHONE_MAX_LENGTH}
              value={fields.phone}
              onChange={(event) => set({ phone: event.target.value })}
            />
          </FormField>
          <FormField id="customer-next-step" label={<T>Next step</T>}>
            <Input
              id="customer-next-step"
              autoComplete="off"
              maxLength={CHITTI_CUSTOMER_NEXT_STEP_MAX_LENGTH}
              placeholder={gt({
                context: "example of a next step with a customer",
              })`Send the offer`}
              value={fields.nextStep}
              onChange={(event) => set({ nextStep: event.target.value })}
            />
          </FormField>
          <FormField
            id="customer-next-step-on"
            label={<T context="the day of a next step">When</T>}
          >
            <Input
              id="customer-next-step-on"
              type="date"
              value={fields.nextStepOn}
              onChange={(event) => set({ nextStepOn: event.target.value })}
            />
          </FormField>
        </div>
        <FormField id="customer-stage" label={<T context="how far along a customer is">Stage</T>}>
          <ToggleGroup
            id="customer-stage"
            value={[fields.stage]}
            onValueChange={([stage]) => {
              if (stage !== undefined) set({ stage: stage as ChittiCustomer["stage"] });
            }}
          >
            {CHITTI_CUSTOMER_STAGES.map((stage) => (
              <Toggle key={stage} value={stage}>
                {m(STAGE_LABELS[stage])}
              </Toggle>
            ))}
          </ToggleGroup>
        </FormField>
        <FormField id="customer-notes" label={<T>Notes</T>}>
          <Textarea
            id="customer-notes"
            maxLength={CHITTI_CUSTOMER_NOTES_MAX_LENGTH}
            value={fields.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </FormField>
        <FormError error={error} />
      </DialogPanel>
      <FormFooter onCancel={closeCrmDialog} saving={saving} complete={complete}>
        {customer === null ? <T>Add customer</T> : <T>Save changes</T>}
      </FormFooter>
    </form>
  );
}

const CURRENCIES = Intl.supportedValuesOf("currency");

function CustomerPicker({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: { readonly id: ChittiCustomerId; readonly name: string } | null;
  readonly onChange: (customer: { readonly id: ChittiCustomerId; readonly name: string }) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query, 150);
  const found = useCrmCustomers({ search, stage: undefined, sort: "name", limit: 50 });
  const customers = found.data?.customers ?? [];
  const items = customers.map((customer) => customer.id);
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  return (
    <Combobox
      items={items}
      filteredItems={items}
      filter={null}
      autoHighlight
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      value={value?.id ?? null}
      onValueChange={(next) => {
        const picked = customers.find((customer) => customer.id === next);
        if (picked !== undefined) onChange(picked);
        close();
      }}
    >
      <ComboboxTrigger
        id={id}
        render={<Button variant="outline" />}
        className="w-full justify-between"
      >
        <span className="min-w-0 flex-1 truncate text-left" dir="auto">
          {value?.name ?? <T>Choose a customer</T>}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </ComboboxTrigger>
      <ComboboxPopup align="start" className="w-(--anchor-width)">
        <ComboboxSearchInput
          aria-label={gt`Search customers`}
          placeholder={gt`Search customers`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ComboboxEmpty>
          <T>No customer matches.</T>
        </ComboboxEmpty>
        <ComboboxList scrollAreaClassName="max-h-72">
          {customers.map((customer, index) => (
            <ComboboxItem key={customer.id} index={index} value={customer.id}>
              <span className="block truncate" dir="auto">
                {customer.company === "" ? customer.name : `${customer.name} · ${customer.company}`}
              </span>
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}

function PaymentForm({
  environmentId,
  payment,
  customer: given,
}: Omit<Extract<CrmDialog, { kind: "payment" }>, "kind"> & {
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const quiet = { reportFailure: false };
  const createPayment = useAtomCommand(serverEnvironment.chittiCrmCreatePayment, quiet);
  const updatePayment = useAtomCommand(serverEnvironment.chittiCrmUpdatePayment, quiet);
  // The currency used most is the likeliest one for the next payment.
  const usual = useCrmPayments({ search: "", status: undefined, limit: 1 }).data?.totals[0];
  const [customer, setCustomer] = useState(given);
  const [draft, setDraft] = useState<Omit<PaymentDraft, "currency">>(() =>
    payment === null
      ? { description: "", amount: "", status: "due", day: localDay(new Date().toISOString()) }
      : { ...draftOf(payment) },
  );
  const [chosenCurrency, setCurrency] = useState<string | null>(payment?.currency ?? null);
  const currency = chosenCurrency ?? usual?.currency ?? "USD";
  const { saving, error, save } = useFormSave(closeCrmDialog);
  const fields = readPaymentDraft({ ...draft, currency });
  const set = (next: Partial<PaymentDraft>) => setDraft({ ...draft, ...next });
  const unreadable =
    draft.amount.trim() !== "" &&
    readPaymentDraft({ ...draft, currency, description: "x", day: "x" }) === null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || fields === null || customer === null) return;
    await save(() =>
      payment === null
        ? createPayment({ environmentId, input: { customerId: customer.id, payment: fields } })
        : updatePayment({ environmentId, input: { id: payment.id, payment: fields } }),
    );
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>{payment === null ? <T>New payment</T> : <T>Edit payment</T>}</DialogTitle>
        <DialogDescription>
          {given === null ? (
            <T>A note of what a customer owes or paid. No money moves.</T>
          ) : (
            given.name
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        {given === null ? (
          <FormField id="payment-customer" label={<T>Customer</T>}>
            <CustomerPicker id="payment-customer" value={customer} onChange={setCustomer} />
          </FormField>
        ) : null}
        <FormField id="payment-description" label={<T>Description</T>}>
          <Input
            id="payment-description"
            autoComplete="off"
            maxLength={CHITTI_PAYMENT_DESCRIPTION_MAX_LENGTH}
            placeholder={gt({ context: "example of what a payment is for" })`Website, first half`}
            value={draft.description}
            onChange={(event) => set({ description: event.target.value })}
          />
        </FormField>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4">
          <FormField id="payment-amount" label={<T>Amount</T>}>
            <Input
              id="payment-amount"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={unreadable || undefined}
              aria-describedby={unreadable ? "payment-amount-error" : undefined}
              value={draft.amount}
              onChange={(event) => set({ amount: event.target.value })}
            />
          </FormField>
          <FormField id="payment-currency" label={<T>Currency</T>}>
            <CurrencySelect id="payment-currency" value={currency} onChange={setCurrency} />
          </FormField>
        </div>
        {unreadable ? (
          <p id="payment-amount-error" className="text-destructive-foreground text-xs">
            <T>Write the amount as a number, like 1250.50.</T>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-4">
          <FormField
            id="payment-status"
            label={<T context="whether a payment is due or paid">Status</T>}
          >
            <ToggleGroup
              id="payment-status"
              value={[draft.status]}
              onValueChange={([status]) => {
                if (status !== undefined) set({ status: status as PaymentDraft["status"] });
              }}
            >
              <Toggle value="due">
                <T context="a payment that is still owed">Due</T>
              </Toggle>
              <Toggle value="paid">
                <T context="a payment that was made">Paid</T>
              </Toggle>
            </ToggleGroup>
          </FormField>
          <FormField
            id="payment-day"
            label={draft.status === "due" ? <T>Due on</T> : <T>Paid on</T>}
          >
            <Input
              id="payment-day"
              type="date"
              value={draft.day}
              onChange={(event) => set({ day: event.target.value })}
            />
          </FormField>
        </div>
        <FormError error={error} />
      </DialogPanel>
      <FormFooter
        onCancel={closeCrmDialog}
        saving={saving}
        complete={fields !== null && customer !== null}
      >
        {payment === null ? <T>Add payment</T> : <T>Save changes</T>}
      </FormFooter>
    </form>
  );
}

const draftOf = ({ description, amount, currency, status, day }: ChittiPayment) => ({
  description,
  amount: plainMoney(amount, currency),
  status,
  day,
});

function CurrencySelect({
  id,
  value,
  onChange,
}: {
  readonly id: string;
  readonly value: string;
  readonly onChange: (currency: string) => void;
}) {
  const locale = useLocale();
  const names = new Intl.DisplayNames(locale, { type: "currency" });
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger id={id}>
        <SelectValue>{value}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {CURRENCIES.map((currency) => (
          <SelectItem key={currency} value={currency}>
            {`${currency} · ${names.of(currency) ?? currency}`}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
