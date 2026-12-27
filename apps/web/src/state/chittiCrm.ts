import { useAtomValue } from "@effect/atom-react";
import type { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";
import type {
  ChittiCustomerQuery,
  ChittiPaymentQuery,
  ChittiSuggestion,
} from "@t3tools/contracts/chittiCrm";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { useEnvironmentQuery, useHeldQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_SUGGESTIONS: ReadonlyArray<ChittiSuggestion> = [];

/** Customers live beside the agents, on the computer this app belongs to. */
export function useCrmCustomers(input: ChittiCustomerQuery) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useHeldQuery(
    useEnvironmentQuery(
      environmentId === null
        ? null
        : serverEnvironment.chittiCrmCustomersLive({ environmentId, input }),
    ),
  );
}

export function useCrmCustomer(id: ChittiCustomerId | null) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useEnvironmentQuery(
    environmentId === null || id === null
      ? null
      : serverEnvironment.chittiCrmCustomerLive({ environmentId, input: { id } }),
  );
}

export function useCrmPayments(input: ChittiPaymentQuery) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useHeldQuery(
    useEnvironmentQuery(
      environmentId === null
        ? null
        : serverEnvironment.chittiCrmPaymentsLive({ environmentId, input }),
    ),
  );
}

/** What agents suggest and the person has not answered, oldest first. */
export function useCrmSuggestions() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiCrmSuggestionsLive({ environmentId, input: {} }),
  );
  const suggestions: ReadonlyArray<ChittiSuggestion> = query.data?.suggestions ?? NO_SUGGESTIONS;
  return { ...query, suggestions };
}
