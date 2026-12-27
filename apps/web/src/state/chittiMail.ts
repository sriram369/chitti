import { useAtomValue } from "@effect/atom-react";
import type { ChittiMailMessageId } from "@t3tools/contracts/baseSchemas";
import type {
  ChittiMailAccount,
  ChittiMailDraft,
  ChittiMailQuery,
} from "@t3tools/contracts/chittiMail";

import { primaryEnvironmentIdAtom } from "./primaryEnvironment";
import { useEnvironmentQuery, useHeldQuery } from "./query";
import { serverEnvironment } from "./server";

const NO_ACCOUNTS: ReadonlyArray<ChittiMailAccount> = [];
const NO_DRAFTS: ReadonlyArray<ChittiMailDraft> = [];

/** Email belongs to the computer this app runs on, so only its own server is asked. */
export function useMailAccounts() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiMailAccountsLive({ environmentId, input: {} }),
  );
  return { ...query, accounts: query.data?.accounts ?? NO_ACCOUNTS };
}

/** Null asks for nothing. */
export function useMailMessages(input: ChittiMailQuery | null) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useHeldQuery(
    useEnvironmentQuery(
      environmentId === null || input === null
        ? null
        : serverEnvironment.chittiMailMessagesLive({ environmentId, input }),
    ),
  );
}

export function useMailOpened(id: ChittiMailMessageId) {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiMailOpened({ environmentId, input: { id } }),
  );
}

export function useMailDrafts() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.chittiMailDraftsLive({ environmentId, input: {} }),
  );
  return { ...query, drafts: query.data?.drafts ?? NO_DRAFTS };
}

/** The drafts only the person can finish: what an agent wrote, and what could not be sent. */
export function useWaitingMailDrafts(): ReadonlyArray<ChittiMailDraft> {
  return useMailDrafts().drafts.filter(
    ({ byAgent, status }) =>
      status === "failed" || status === "unsure" || (byAgent && status === "open"),
  );
}
