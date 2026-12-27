import type { ChittiCrmChange, ChittiCrmError } from "@t3tools/contracts/chittiCrm";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { parseMoney, plainMoney } from "@t3tools/shared/money";
import * as Effect from "effect/Effect";

import * as ChittiCrm from "../../../chitti/ChittiCrm.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { CrmToolkit } from "./tools.ts";

const DEFAULT_LIMIT = 50;

const toFailure = (error: ChittiCrmError) =>
  new OrchestratorMcpFailure({
    code: error.reason === "internal" ? "orchestration_error" : "invalid_request",
    message: error.message,
  });

const suggest = Effect.fn("CrmToolkit.suggest")(function* (
  change: ChittiCrmChange,
  reason: string,
) {
  const { thread } = yield* McpInvocationContext.McpInvocationContext;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const crm = yield* ChittiCrm.ChittiCrm;
  // An unreadable chat costs the suggestion its author, not the suggestion.
  const shell =
    thread === undefined
      ? null
      : yield* threads.getThreadShell(thread.threadId).pipe(Effect.orElseSucceed(() => null));
  const suggestion = yield* crm
    .suggest({ projectId: shell?.projectId ?? null, change, reason })
    .pipe(Effect.mapError(toFailure));
  return { suggestionId: suggestion.id, status: "waiting_for_user" as const };
});

const linkedCallers = { refused: "suggest changes to this environment's customers" } as const;

export const layer = McpToolAccess.toLayer(CrmToolkit, {
  crm_search_customers: McpToolAccess.reads(({ search = "", limit = DEFAULT_LIMIT, stage }) =>
    ChittiCrm.ChittiCrm.pipe(
      Effect.flatMap((crm) => crm.findCustomers({ search, stage, sort: "recent", limit })),
      Effect.mapError(toFailure),
    ),
  ),
  crm_read_customer: McpToolAccess.reads(({ customerId }) =>
    ChittiCrm.ChittiCrm.pipe(
      Effect.flatMap((crm) => crm.readCustomer({ id: customerId })),
      Effect.map(({ customer, payments }) => ({
        customer,
        payments: payments.map(({ customerId: _id, customerName: _name, amount, ...payment }) => ({
          ...payment,
          amount: plainMoney(amount, payment.currency),
        })),
      })),
      Effect.mapError(toFailure),
    ),
  ),
  crm_suggest_customer: McpToolAccess.writes(
    ({ customerId, reason, note, ...fields }) =>
      suggest(
        customerId === undefined
          ? { kind: "addCustomer", customer: { ...fields, notes: note } }
          : { kind: "updateCustomer", customerId, changes: fields, note: note ?? "" },
        reason,
      ),
    { linkedCallers },
  ),
  crm_suggest_payment: McpToolAccess.writes(
    ({ customerId, reason, amount, ...payment }) =>
      Effect.gen(function* () {
        const units = parseMoney(amount, payment.currency.trim().toUpperCase());
        if (units === null) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "`amount` must be a number like 1250.50, without a currency sign.",
          });
        }
        return yield* suggest(
          { kind: "addPayment", customerId, payment: { ...payment, amount: units } },
          reason,
        );
      }),
    { linkedCallers },
  ),
});
