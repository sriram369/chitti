import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import { requestConfirmDialog } from "~/confirmDialog";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";
import { fitsShortForm } from "./automations.logic";
import { openAutomationDialog } from "./automationStore";

export function useAutomationActions() {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const quiet = { reportFailure: false };
  const setEnabled = useAtomCommand(serverEnvironment.setScheduledTaskEnabled, quiet);
  const runNow = useAtomCommand(serverEnvironment.runScheduledTaskNow, quiet);
  const remove = useAtomCommand(serverEnvironment.deleteScheduledTask, quiet);

  /** Tells the person when it failed. */
  const worked = <A, E>(result: AtomCommandResult<A, E>, title: string) => {
    if (result._tag === "Success") return true;
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
    return false;
  };

  if (environmentId === null) return null;
  const openChat = ({ threadId }: ScheduledTask) => {
    if (threadId === null) return;
    void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  };
  return {
    openChat,
    turn: async ({ id, title }: ScheduledTask, enabled: boolean) => {
      worked(
        await setEnabled({ environmentId, input: { id, enabled } }),
        enabled ? gt`Could not turn on ${{ title }}` : gt`Could not turn off ${{ title }}`,
      );
    },
    runNow: async (task: ScheduledTask, agent: ChittiAgent | null) => {
      const { id, title } = task;
      const started = worked(
        await runNow({ environmentId, input: { id } }),
        gt`Could not start ${{ title }}`,
      );
      if (!started) return;
      toastManager.add({
        type: "success",
        title: agent === null ? gt`${{ title }} started` : gt`${{ name: agent.name }} is on it`,
        ...(task.threadId === null
          ? {}
          : { actionProps: { children: gt`Open chat`, onClick: () => openChat(task) } }),
      });
    },
    edit: (task: ScheduledTask, agent: ChittiAgent | null) => {
      if (fitsShortForm(task, agent)) openAutomationDialog({ kind: "edit", task });
      else {
        void navigate({
          to: "/settings/scheduled-tasks",
          search: { environmentId, taskId: task.id },
        });
      }
    },
    remove: async ({ id, title }: ScheduledTask) => {
      const confirmed = await requestConfirmDialog(
        gt`Delete ${{ title }}? What it wrote so far stays in the chat.`,
        { variant: "destructive" },
      );
      if (confirmed !== true) return;
      worked(await remove({ environmentId, input: { id } }), gt`Could not delete ${{ title }}`);
    },
  };
}
