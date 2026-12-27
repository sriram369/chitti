import { useAtomValue } from "@effect/atom-react";
import type { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";
import type {
  ChittiCustomerQuery,
  ChittiPaymentQuery,
  ChittiSuggestion,
} from "@t3tools/contracts/chittiCrm";
import { useState } from "react";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { type EnvironmentQueryView, useEnvironmentQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_SUGGESTIONS: ReadonlyArray<ChittiSuggestion> = [];

/** Keeps the last answer on screen while a changed search waits for its own. */
function useHeld<A, E>(query: EnvironmentQueryView<A, E>): EnvironmentQueryView<A, E> {
  const [held, setHeld] = useState(query.data);
  if (query.data !== null && query.data !== held) setHeld(query.data);
  return { ...query, data: query.data ?? held };
}

/** Customers live beside the agents, on the computer this app belongs to. */
export function useCrmCustomers(input: ChittiCustomerQuery) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useHeld(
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
  return useHeld(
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
