import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { useWaitingAppChanges } from "~/state/chittiApps";
import { useCrmSuggestions } from "~/state/chittiCrm";
import { useWaitingMailDrafts } from "~/state/chittiMail";
import { useChittiRooms } from "~/state/chittiRooms";
import { useDelegatedUnderParent, useQuietThreadShells } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { workflowEnvironmentIdsAtom } from "../workflows/useWorkflowEnvironmentIds";
import { type Dashboard, readDashboard } from "./dashboard.logic";

export function useDashboard(): Dashboard {
  const threads = useQuietThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const rooms = useChittiRooms();
  const now = useMinuteTimestamp();
  return readDashboard({
    threads,
    delegatedUnderParent,
    rooms: rooms.active,
    roomsEnvironmentId: rooms.environmentId,
    now,
  });
}

const workflowNeedsYouAtom = Atom.make((get) =>
  get(workflowEnvironmentIdsAtom).some((environmentId) => {
    const counts = get(serverEnvironment.workflowCountsLive({ environmentId, input: {} }));
    return (AsyncResult.getOrElse(counts, () => null)?.needsYou ?? 0) > 0;
  }),
).pipe(Atom.withLabel("web-dashboard:workflow-needs-you"));

/** Whether the dashboard has anything under Needs you, for the dot beside its name. */
export function useSomethingNeedsYou(): boolean {
  const workflowNeedsYou = useAtomValue(workflowNeedsYouAtom);
  const { suggestions } = useCrmSuggestions();
  const drafts = useWaitingMailDrafts();
  const appChanges = useWaitingAppChanges();
  return (
    useDashboard().waiting.length > 0 ||
    workflowNeedsYou ||
    suggestions.length > 0 ||
    drafts.length > 0 ||
    appChanges.length > 0
  );
}
