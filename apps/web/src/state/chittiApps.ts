import { useAtomValue } from "@effect/atom-react";
import type { ChittiAppChange } from "@t3tools/contracts/chittiApps";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { useEnvironmentQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_CHANGES: ReadonlyArray<ChittiAppChange> = [];

/** What agents want to change in the person's apps and the person has not answered, oldest first. */
export function useWaitingAppChanges(): ReadonlyArray<ChittiAppChange> {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiAppsChangesLive({ environmentId, input: {} }),
  );
  return query.data?.changes ?? NO_CHANGES;
}
