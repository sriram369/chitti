import { useAtomValue } from "@effect/atom-react";
import type {
  ChittiCustomer,
  ChittiCustomerFilter,
  ChittiCustomerStage,
  ChittiPayment,
  ChittiPaymentFilter,
  ChittiSuggestion,
} from "@t3tools/contracts/chittiCrm";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { plainMoney } from "@t3tools/shared/money";
import { useGT, useMessages } from "gt-react";

import { requestConfirmDialog } from "~/confirmDialog";
import { downloadTextFile } from "~/lib/downloadTextFile";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";
import { CUSTOMER_FIELDS, localDay, toCsv } from "./crm.logic";
import { FIELD_LABELS, STAGE_LABELS } from "./crmLabels";

export function useCrmActions() {
  const gt = useGT();
  const m = useMessages();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const quiet = { reportFailure: false };
  const updateCustomer = useAtomCommand(serverEnvironment.chittiCrmUpdateCustomer, quiet);
  const deleteCustomer = useAtomCommand(serverEnvironment.chittiCrmDeleteCustomer, quiet);
  const updatePayment = useAtomCommand(serverEnvironment.chittiCrmUpdatePayment, quiet);
  const deletePayment = useAtomCommand(serverEnvironment.chittiCrmDeletePayment, quiet);
  const acceptSuggestion = useAtomCommand(serverEnvironment.chittiCrmAcceptSuggestion, quiet);
  const declineSuggestion = useAtomCommand(serverEnvironment.chittiCrmDeclineSuggestion, quiet);
  const exportCustomers = useAtomCommand(serverEnvironment.chittiCrmExportCustomers, quiet);
  const exportPayments = useAtomCommand(serverEnvironment.chittiCrmExportPayments, quiet);

  /** Tells the person when it failed. The value is null then. */
  const settled = <A, E>(result: AtomCommandResult<A, E>, title: string) => {
    if (result._tag === "Success") return { value: result.value };
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
    return null;
  };
  const save = (name: string, rows: ReadonlyArray<ReadonlyArray<string>>) =>
    downloadTextFile(
      `${name}-${localDay(new Date().toISOString())}.csv`,
      toCsv(rows),
      "text/csv;charset=utf-8",
    );

  if (environmentId === null) return null;
  return {
    setStage: async (customer: ChittiCustomer, stage: ChittiCustomerStage) => {
      const input = { id: customer.id, changes: { stage } };
      settled(
        await updateCustomer({ environmentId, input }),
        gt`Could not change ${{ name: customer.name }}`,
      );
    },
    /** Returns whether the customer is gone. */
    deleteCustomer: async (customer: ChittiCustomer) => {
      const confirmed = await requestConfirmDialog(
        gt`Delete ${{ name: customer.name }}? Their notes, payments and suggestions are deleted too. This cannot be undone.`,
        { variant: "destructive" },
      );
      if (confirmed !== true) return false;
      const result = await deleteCustomer({ environmentId, input: { id: customer.id } });
      return settled(result, gt`Could not delete ${{ name: customer.name }}`) !== null;
    },
    /** The day becomes the day it was paid. */
    markPaid: async ({ id, description, amount, currency }: ChittiPayment) => {
      const day = localDay(new Date().toISOString());
      const input = {
        id,
        payment: { description, amount, currency, status: "paid" as const, day },
      };
      settled(
        await updatePayment({ environmentId, input }),
        gt`Could not change ${{ name: description }}`,
      );
    },
    deletePayment: async (payment: ChittiPayment) => {
      const confirmed = await requestConfirmDialog(
        gt`Delete the payment ${{ name: payment.description }}? This cannot be undone.`,
        { variant: "destructive" },
      );
      if (confirmed !== true) return;
      settled(
        await deletePayment({ environmentId, input: { id: payment.id } }),
        gt`Could not delete ${{ name: payment.description }}`,
      );
    },
    accept: async (suggestion: ChittiSuggestion) => {
      const result = await acceptSuggestion({ environmentId, input: { id: suggestion.id } });
      settled(result, gt`Could not accept the suggestion`);
    },
    decline: async (suggestion: ChittiSuggestion) => {
      const result = await declineSuggestion({ environmentId, input: { id: suggestion.id } });
      settled(result, gt`Could not decline the suggestion`);
    },
    exportCustomers: async (input: ChittiCustomerFilter) => {
      const done = settled(
        await exportCustomers({ environmentId, input }),
        gt`Could not export the customers`,
      );
      if (done === null) return;
      save(gt({ context: "name of a file with a list of customers" })`customers`, [
        CUSTOMER_FIELDS.map((field) => m(FIELD_LABELS[field])),
        ...done.value.customers.map((customer) =>
          CUSTOMER_FIELDS.map((field) =>
            field === "stage" ? m(STAGE_LABELS[customer.stage]) : customer[field],
          ),
        ),
      ]);
    },
    exportPayments: async (input: ChittiPaymentFilter) => {
      const done = settled(
        await exportPayments({ environmentId, input }),
        gt`Could not export the payments`,
      );
      if (done === null) return;
      save(gt({ context: "name of a file with a list of payments" })`payments`, [
        [
          gt`Customer`,
          gt`Description`,
          gt`Amount`,
          gt`Currency`,
          gt({ context: "whether a payment is due or paid" })`Status`,
          gt`Date`,
        ],
        ...done.value.payments.map((payment) => [
          payment.customerName,
          payment.description,
          plainMoney(payment.amount, payment.currency),
          payment.currency,
          payment.status === "due"
            ? gt({ context: "a payment that is still owed" })`Due`
            : gt({ context: "a payment that was made" })`Paid`,
          payment.day,
        ]),
      ]);
    },
  };
}
