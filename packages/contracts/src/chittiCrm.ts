import * as Schema from "effect/Schema";

import {
  ChittiAgentId,
  ChittiCustomerId,
  ChittiPaymentId,
  ChittiSuggestionId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

export const CHITTI_CUSTOMER_NAME_MAX_LENGTH = 120;
export const CHITTI_CUSTOMER_EMAIL_MAX_LENGTH = 254;
export const CHITTI_CUSTOMER_PHONE_MAX_LENGTH = 40;
export const CHITTI_CUSTOMER_NEXT_STEP_MAX_LENGTH = 200;
export const CHITTI_CUSTOMER_NOTES_MAX_LENGTH = 20_000;
export const CHITTI_PAYMENT_DESCRIPTION_MAX_LENGTH = 200;
/** One answer never holds more rows than this. */
export const CHITTI_CRM_PAGE_MAX_LENGTH = 5_000;

// `chitti-core` answers a value that is too long in words, so these only stop abuse.
const Text = Schema.String.check(Schema.isMaxLength(1_000));
const LongText = Schema.String.check(Schema.isMaxLength(100_000));
const Search = Schema.String.check(Schema.isMaxLength(200));
const Limit = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: CHITTI_CRM_PAGE_MAX_LENGTH }),
);

export const CHITTI_CUSTOMER_STAGES = ["lead", "talking", "customer", "past"] as const;
export const ChittiCustomerStage = Schema.Literals(CHITTI_CUSTOMER_STAGES);
export type ChittiCustomerStage = typeof ChittiCustomerStage.Type;

/** A customer in a list. A text that is not known is empty, dates included. */
export const ChittiCustomerSummary = Schema.Struct({
  id: ChittiCustomerId,
  name: Schema.String,
  company: Schema.String,
  email: Schema.String,
  phone: Schema.String,
  stage: ChittiCustomerStage,
  nextStep: Schema.String,
  /** Like 2026-12-31. */
  nextStepOn: Schema.String,
  createdAt: Schema.Int,
  updatedAt: Schema.Int,
});
export type ChittiCustomerSummary = typeof ChittiCustomerSummary.Type;

export const ChittiCustomer = Schema.Struct({
  ...ChittiCustomerSummary.fields,
  notes: Schema.String,
});
export type ChittiCustomer = typeof ChittiCustomer.Type;

/** A field that is left out keeps its value. */
export const ChittiCustomerFields = Schema.Struct({
  name: Schema.optional(Text),
  company: Schema.optional(Text),
  email: Schema.optional(Text),
  phone: Schema.optional(Text),
  stage: Schema.optional(ChittiCustomerStage),
  nextStep: Schema.optional(Text),
  nextStepOn: Schema.optional(Text),
  notes: Schema.optional(LongText),
});
export type ChittiCustomerFields = typeof ChittiCustomerFields.Type;

export const ChittiCustomerSort = Schema.Literals(["recent", "name", "nextStep"]);
export type ChittiCustomerSort = typeof ChittiCustomerSort.Type;

export const ChittiCustomerFilter = Schema.Struct({
  search: Search,
  stage: Schema.optional(ChittiCustomerStage),
  sort: ChittiCustomerSort,
});
export type ChittiCustomerFilter = typeof ChittiCustomerFilter.Type;

export const ChittiCustomerQuery = Schema.Struct({ ...ChittiCustomerFilter.fields, limit: Limit });
export type ChittiCustomerQuery = typeof ChittiCustomerQuery.Type;

export const ChittiCustomerPage = Schema.Struct({
  customers: Schema.Array(ChittiCustomerSummary),
  /** How many match the search in each stage, whichever stage is shown. */
  counts: Schema.Struct({
    lead: Schema.Int,
    talking: Schema.Int,
    customer: Schema.Int,
    past: Schema.Int,
  }),
});
export type ChittiCustomerPage = typeof ChittiCustomerPage.Type;

export const ChittiCustomerTarget = Schema.Struct({ id: ChittiCustomerId });
export type ChittiCustomerTarget = typeof ChittiCustomerTarget.Type;

export const ChittiCustomerUpdateInput = Schema.Struct({
  id: ChittiCustomerId,
  changes: ChittiCustomerFields,
});
export type ChittiCustomerUpdateInput = typeof ChittiCustomerUpdateInput.Type;

export const ChittiPaymentStatus = Schema.Literals(["due", "paid"]);
export type ChittiPaymentStatus = typeof ChittiPaymentStatus.Type;

export const ChittiPaymentFields = Schema.Struct({
  description: Text,
  /** In the currency's smallest unit, so 12.50 USD is 1250. */
  amount: Schema.Int,
  currency: Text,
  status: ChittiPaymentStatus,
  /** The day it is due, or the day it was paid, like 2026-12-31. */
  day: Text,
});
export type ChittiPaymentFields = typeof ChittiPaymentFields.Type;

export const ChittiPayment = Schema.Struct({
  ...ChittiPaymentFields.fields,
  id: ChittiPaymentId,
  customerId: ChittiCustomerId,
  customerName: Schema.String,
  createdAt: Schema.Int,
});
export type ChittiPayment = typeof ChittiPayment.Type;

export const ChittiPaymentFilter = Schema.Struct({
  search: Search,
  status: Schema.optional(ChittiPaymentStatus),
});
export type ChittiPaymentFilter = typeof ChittiPaymentFilter.Type;

export const ChittiPaymentQuery = Schema.Struct({ ...ChittiPaymentFilter.fields, limit: Limit });
export type ChittiPaymentQuery = typeof ChittiPaymentQuery.Type;

export const ChittiPaymentPage = Schema.Struct({
  payments: Schema.Array(ChittiPayment),
  /** What the matching payments add up to in each currency. */
  totals: Schema.Array(
    Schema.Struct({ currency: Schema.String, due: Schema.Int, paid: Schema.Int }),
  ),
  /** How many match, whether shown or not. */
  count: Schema.Int,
});
export type ChittiPaymentPage = typeof ChittiPaymentPage.Type;

export const ChittiPaymentTarget = Schema.Struct({ id: ChittiPaymentId });
export type ChittiPaymentTarget = typeof ChittiPaymentTarget.Type;

export const ChittiPaymentCreateInput = Schema.Struct({
  customerId: ChittiCustomerId,
  payment: ChittiPaymentFields,
});
export type ChittiPaymentCreateInput = typeof ChittiPaymentCreateInput.Type;

export const ChittiPaymentUpdateInput = Schema.Struct({
  id: ChittiPaymentId,
  payment: ChittiPaymentFields,
});
export type ChittiPaymentUpdateInput = typeof ChittiPaymentUpdateInput.Type;

export const ChittiCustomerDetail = Schema.Struct({
  customer: ChittiCustomer,
  payments: Schema.Array(ChittiPayment),
});
export type ChittiCustomerDetail = typeof ChittiCustomerDetail.Type;

/** What an agent may ask for. It becomes real only when the person accepts it. */
export const ChittiCrmChange = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("addCustomer"), customer: ChittiCustomerFields }),
  Schema.Struct({
    kind: Schema.Literal("updateCustomer"),
    customerId: ChittiCustomerId,
    changes: ChittiCustomerFields,
    /** Goes below the notes that are there. Agents cannot rewrite notes. */
    note: LongText,
  }),
  Schema.Struct({
    kind: Schema.Literal("addPayment"),
    customerId: ChittiCustomerId,
    payment: ChittiPaymentFields,
  }),
]);
export type ChittiCrmChange = typeof ChittiCrmChange.Type;

export const ChittiSuggestion = Schema.Struct({
  id: ChittiSuggestionId,
  /** Null when it came from a chat that is no agent's. */
  agentId: Schema.NullOr(ChittiAgentId),
  /** The customer as they are now, unless the change adds them. */
  customer: Schema.NullOr(ChittiCustomerSummary),
  change: ChittiCrmChange,
  reason: Schema.String,
  createdAt: Schema.Int,
});
export type ChittiSuggestion = typeof ChittiSuggestion.Type;

export const ChittiSuggestionTarget = Schema.Struct({ id: ChittiSuggestionId });
export type ChittiSuggestionTarget = typeof ChittiSuggestionTarget.Type;

export const ChittiSuggestionListInput = Schema.Struct({});
/** Oldest first. */
export const ChittiSuggestionListResult = Schema.Struct({
  suggestions: Schema.Array(ChittiSuggestion),
});
export type ChittiSuggestionListResult = typeof ChittiSuggestionListResult.Type;

export const ChittiCustomerExport = Schema.Struct({ customers: Schema.Array(ChittiCustomer) });
export type ChittiCustomerExport = typeof ChittiCustomerExport.Type;
export const ChittiPaymentExport = Schema.Struct({ payments: Schema.Array(ChittiPayment) });
export type ChittiPaymentExport = typeof ChittiPaymentExport.Type;

export class ChittiCrmError extends Schema.TaggedError<ChittiCrmError>()("ChittiCrmError", {
  reason: Schema.Literals(["invalid", "not_found", "conflict", "internal"]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

/** What an agent's tool takes to say why it suggests something. */
export const ChittiSuggestionReason = TrimmedNonEmptyString.check(Schema.isMaxLength(1_000));
