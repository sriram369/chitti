import type { ChittiAgentId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

type AgentDialog =
  | { readonly kind: "create" }
  | { readonly kind: "edit"; readonly agentId: ChittiAgentId };

export const useAgentDialogStore = create<{ readonly dialog: AgentDialog | null }>(() => ({
  dialog: null,
}));

export const openCreateAgent = () => useAgentDialogStore.setState({ dialog: { kind: "create" } });
export const openEditAgent = (agentId: ChittiAgentId) =>
  useAgentDialogStore.setState({ dialog: { kind: "edit", agentId } });
export const closeAgentDialog = () => useAgentDialogStore.setState({ dialog: null });
