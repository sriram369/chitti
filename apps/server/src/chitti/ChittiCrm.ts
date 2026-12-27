/**
 * Customers, their payments, and the changes agents suggest. `chitti-core` keeps them.
 *
 * Agents reach `suggest` and the reads only. What they suggest changes nothing until the person
 * accepts it.
 */
import type { ChittiAgentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import {
  type ChittiCrmChange,
  ChittiCrmError,
  ChittiCustomer,
  type ChittiCustomerDetail,
  type ChittiCustomerExport,
  type ChittiCustomerFields,
  type ChittiCustomerFilter,
  ChittiCustomerPage,
  type ChittiCustomerQuery,
  type ChittiCustomerTarget,
  type ChittiCustomerUpdateInput,
  ChittiPayment,
  type ChittiPaymentCreateInput,
  type ChittiPaymentExport,
  type ChittiPaymentFilter,
  ChittiPaymentPage,
  type ChittiPaymentQuery,
  type ChittiPaymentTarget,
  type ChittiPaymentUpdateInput,
  ChittiSuggestion,
  type ChittiSuggestionListResult,
  type ChittiSuggestionTarget,
  CHITTI_CRM_PAGE_MAX_LENGTH,
} from "@t3tools/contracts/chittiCrm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ChittiCore from "./ChittiCore.ts";

/** A file has every match, so its limit only keeps the query's shape. */
const EVERYTHING = 1_000_000;

type Live<A> = Stream.Stream<A, ChittiCrmError>;
type Answer<A> = Effect.Effect<A, ChittiCrmError>;

export class ChittiCrm extends Context.Service<
  ChittiCrm,
  {
    /** The streams send their answer again whenever anything in the CRM changes. */
    readonly customers: (input: ChittiCustomerQuery) => Live<ChittiCustomerPage>;
    readonly customer: (input: ChittiCustomerTarget) => Live<ChittiCustomerDetail>;
    readonly payments: (input: ChittiPaymentQuery) => Live<ChittiPaymentPage>;
    readonly suggestions: () => Live<ChittiSuggestionListResult>;
    readonly findCustomers: (input: ChittiCustomerQuery) => Answer<ChittiCustomerPage>;
    readonly readCustomer: (input: ChittiCustomerTarget) => Answer<ChittiCustomerDetail>;
    readonly exportCustomers: (input: ChittiCustomerFilter) => Answer<ChittiCustomerExport>;
    readonly exportPayments: (input: ChittiPaymentFilter) => Answer<ChittiPaymentExport>;
    readonly createCustomer: (input: ChittiCustomerFields) => Answer<ChittiCustomer>;
    readonly updateCustomer: (input: ChittiCustomerUpdateInput) => Answer<ChittiCustomer>;
    /** Also removes the customer's payments and the suggestions about them. */
    readonly deleteCustomer: (input: ChittiCustomerTarget) => Answer<void>;
    readonly createPayment: (input: ChittiPaymentCreateInput) => Answer<ChittiPayment>;
    readonly updatePayment: (input: ChittiPaymentUpdateInput) => Answer<ChittiPayment>;
    readonly deletePayment: (input: ChittiPaymentTarget) => Answer<void>;
    readonly suggest: (input: {
      /** The project the asking chat is in. An agent's chats are all in its own. */
      readonly projectId: ProjectId | null;
      readonly change: ChittiCrmChange;
      readonly reason: string;
    }) => Answer<ChittiSuggestion>;
    readonly acceptSuggestion: (input: ChittiSuggestionTarget) => Answer<void>;
    readonly declineSuggestion: (input: ChittiSuggestionTarget) => Answer<void>;
  }
>()("chitti/chitti/ChittiCrm") {}

const AgentList = Schema.Array(ChittiAgent);
const CustomerList = Schema.Array(ChittiCustomer);
const PaymentList = Schema.Array(ChittiPayment);
const SuggestionList = Schema.Array(ChittiSuggestion);

const fromCore = (error: ChittiCore.ChittiCoreError): ChittiCrmError =>
  error._tag === "ChittiCoreRefusedError"
    ? new ChittiCrmError({ reason: error.code, message: error.reply })
    : new ChittiCrmError({
        reason: "internal",
        message:
          "Chitti could not reach its records. Try again, and restart the app if it keeps happening.",
        cause: error,
      });

const make = Effect.gen(function* () {
  const core = yield* ChittiCore.ChittiCore;
  // Every change is read again in full, so slow subscribers need only the newest signal.
  const changes = yield* PubSub.sliding<void>(1);

  const ask = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    core.request(method, params, result).pipe(Effect.mapError(fromCore));
  const change = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    ask(method, params, result).pipe(Effect.tap(() => PubSub.publish(changes, undefined)));
  const act = (method: string, params: unknown) =>
    change(method, params, Schema.Null).pipe(Effect.asVoid);

  const following = <A>(read: Answer<A>): Live<A> =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(read),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => read)),
        );
      }),
    );

  const findCustomers: ChittiCrm["Service"]["findCustomers"] = Effect.fn("ChittiCrm.findCustomers")(
    (input) => ask("customers.list", input, ChittiCustomerPage),
  );

  const readCustomer: ChittiCrm["Service"]["readCustomer"] = Effect.fn("ChittiCrm.readCustomer")(
    function* ({ id }) {
      const customer = yield* ask("customers.get", { id }, ChittiCustomer);
      const { payments } = yield* ask(
        "payments.list",
        { customerId: id, limit: CHITTI_CRM_PAGE_MAX_LENGTH },
        ChittiPaymentPage,
      );
      return { customer, payments };
    },
  );

  const agentIn = Effect.fnUntraced(function* (projectId: ProjectId | null) {
    if (projectId === null) return null;
    const agents = yield* ask("agents.list", {}, AgentList);
    return agents.find((agent) => agent.projectId === projectId)?.id ?? null;
  });

  return ChittiCrm.of({
    customers: (input) => following(findCustomers(input)),
    customer: (input) => following(readCustomer(input)),
    payments: (input) => following(ask("payments.list", input, ChittiPaymentPage)),
    suggestions: () =>
      following(
        ask("suggestions.list", {}, SuggestionList).pipe(
          Effect.map((suggestions) => ({ suggestions })),
        ),
      ),
    findCustomers,
    readCustomer,
    exportCustomers: Effect.fn("ChittiCrm.exportCustomers")((input) =>
      ask("customers.export", { ...input, limit: EVERYTHING }, CustomerList).pipe(
        Effect.map((customers) => ({ customers })),
      ),
    ),
    exportPayments: Effect.fn("ChittiCrm.exportPayments")((input) =>
      ask("payments.export", { ...input, limit: EVERYTHING }, PaymentList).pipe(
        Effect.map((payments) => ({ payments })),
      ),
    ),
    createCustomer: Effect.fn("ChittiCrm.createCustomer")((input) =>
      change("customers.create", input, ChittiCustomer),
    ),
    updateCustomer: Effect.fn("ChittiCrm.updateCustomer")((input) =>
      change("customers.update", input, ChittiCustomer),
    ),
    deleteCustomer: Effect.fn("ChittiCrm.deleteCustomer")((input) =>
      act("customers.delete", input),
    ),
    createPayment: Effect.fn("ChittiCrm.createPayment")((input) =>
      change("payments.create", input, ChittiPayment),
    ),
    updatePayment: Effect.fn("ChittiCrm.updatePayment")((input) =>
      change("payments.update", input, ChittiPayment),
    ),
    deletePayment: Effect.fn("ChittiCrm.deletePayment")((input) => act("payments.delete", input)),
    suggest: Effect.fn("ChittiCrm.suggest")(function* ({ projectId, ...suggestion }) {
      const agentId: ChittiAgentId | null = yield* agentIn(projectId);
      return yield* change("suggestions.make", { ...suggestion, agentId }, ChittiSuggestion);
    }),
    acceptSuggestion: Effect.fn("ChittiCrm.acceptSuggestion")((input) =>
      act("suggestions.accept", input),
    ),
    declineSuggestion: Effect.fn("ChittiCrm.declineSuggestion")((input) =>
      act("suggestions.decline", input),
    ),
  });
});

export const layer = Layer.effect(ChittiCrm, make);
