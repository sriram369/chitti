import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import { useRightPanelStore } from "~/rightPanelStore";
import { readThreadShell } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";
import { useDefaultAgentModel } from "./AgentModelPicker";

export function useAgentActions(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const defaultModel = useDefaultAgentModel(environmentId);
  const openAgent = useAtomCommand(serverEnvironment.openChittiAgent, { reportFailure: false });
  const archiveAgent = useAtomCommand(serverEnvironment.archiveChittiAgent, {
    reportFailure: false,
  });
  const restoreAgent = useAtomCommand(serverEnvironment.restoreChittiAgent, {
    reportFailure: false,
  });

  const showFailure = (title: string, failure: Parameters<typeof squashAtomCommandFailure>[0]) => {
    const description = thrownErrorMessage(squashAtomCommandFailure(failure), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
  };
  const showNoModel = () =>
    toastManager.add({
      type: "error",
      title: gt`No model is ready`,
      description: gt`Sign in to Claude or Codex in Settings, then try again.`,
    });
  const goTo = (agent: ChittiAgent) => {
    if (agent.threadId === null) return;
    // The card lists the folder, editor and scripts, which a chat with an agent rarely needs.
    useRightPanelStore
      .getState()
      .setThreadPanelOpen(scopeThreadRef(environmentId, agent.threadId), "inline", false);
    void navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId, threadId: agent.threadId },
    });
  };

  return {
    open: async (agent: ChittiAgent) => {
      // A listed chat opens at once. Anything else asks the server, which makes a missing one.
      if (
        agent.threadId !== null &&
        readThreadShell(scopeThreadRef(environmentId, agent.threadId)) !== null
      ) {
        goTo(agent);
        return;
      }
      if (defaultModel === null) {
        showNoModel();
        return;
      }
      const result = await openAgent({
        environmentId,
        input: { id: agent.id, modelSelection: defaultModel },
      });
      if (result._tag === "Success") goTo(result.value);
      else showFailure(gt`Could not open ${{ name: agent.name }}`, result);
    },
    archive: async (agent: ChittiAgent, { leavePage }: { readonly leavePage: boolean }) => {
      const result = await archiveAgent({ environmentId, input: { id: agent.id } });
      if (result._tag === "Failure") {
        showFailure(gt`Could not archive ${{ name: agent.name }}`, result);
        return;
      }
      if (leavePage) void navigate({ to: "/agents" });
    },
    restore: async (agent: ChittiAgent) => {
      if (defaultModel === null) {
        showNoModel();
        return;
      }
      const result = await restoreAgent({
        environmentId,
        input: { id: agent.id, modelSelection: defaultModel },
      });
      if (result._tag === "Success") goTo(result.value);
      else showFailure(gt`Could not restore ${{ name: agent.name }}`, result);
    },
  };
}
