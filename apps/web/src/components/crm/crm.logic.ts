import type {
  ChittiCustomer,
  ChittiCustomerFields,
  ChittiPaymentFields,
  ChittiSuggestion,
} from "@t3tools/contracts/chittiCrm";
import { parseMoney } from "@t3tools/shared/money";

export type CustomerField = keyof ChittiCustomerFields;

/** Everything the person can write about a customer. */
export type CustomerDraft = Pick<ChittiCustomer, CustomerField>;

export const CUSTOMER_FIELDS = [
  "name",
  "company",
  "email",
  "phone",
  "stage",
  "nextStep",
  "nextStepOn",
  "notes",
] as const satisfies ReadonlyArray<CustomerField>;

/** Today on this computer's calendar, in the form days are kept in. */
export function localDay(now: string): string {
  const date = new Date(now);
  const part = (value: number, length: number) => String(value).padStart(length, "0");
  return `${part(date.getFullYear(), 4)}-${part(date.getMonth() + 1, 2)}-${part(date.getDate(), 2)}`;
}

export function formatDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

export interface SuggestedField {
  readonly field: CustomerField;
  /** Empty when there was nothing. */
  readonly before: string;
  readonly after: string;
}

/** What accepting would write, field by field. Fields that would stay the same are left out. */
export function suggestedFields({
  change,
  customer,
}: Pick<ChittiSuggestion, "change" | "customer">): ReadonlyArray<SuggestedField> {
  if (change.kind === "addPayment") return [];
  const fields = change.kind === "addCustomer" ? change.customer : change.changes;
  const rows = CUSTOMER_FIELDS.flatMap((field): SuggestedField[] => {
    const after = fields[field];
    const before = customer === null || field === "notes" ? "" : customer[field];
    if (after === undefined || after === before) return [];
    // The headline already names a new customer.
    if (change.kind === "addCustomer" && (field === "name" || after === "")) return [];
    return [{ field, before, after }];
  });
  return change.kind === "updateCustomer" && change.note !== ""
    ? [...rows, { field: "notes", before: "", after: change.note }]
    : rows;
}

/** Only what the person changed, so an edit does not undo what was saved meanwhile. */
export function changedFields(before: CustomerDraft, after: CustomerDraft): ChittiCustomerFields {
  return Object.fromEntries(
    CUSTOMER_FIELDS.flatMap((field) =>
      after[field].trim() === before[field] ? [] : [[field, after[field]]],
    ),
  );
}

export interface PaymentDraft extends Omit<ChittiPaymentFields, "amount"> {
  /** As it was typed. */
  readonly amount: string;
}

/** Null while something is missing or the amount cannot be read. */
export function readPaymentDraft(draft: PaymentDraft): ChittiPaymentFields | null {
  const amount = parseMoney(draft.amount, draft.currency);
  if (amount === null || amount === 0 || !draft.description.trim() || !draft.day) return null;
  return { ...draft, amount };
}

/** A spreadsheet runs a cell that starts with one of these as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Rows as a CSV file that Excel, Numbers and Sheets read the same way. */
export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  const cell = (value: string) => {
    const safe = FORMULA_START.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  // Excel reads UTF-8 only after the byte order mark.
  return `\uFEFF${rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("")}`;
}
