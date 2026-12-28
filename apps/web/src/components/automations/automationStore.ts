import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { create } from "zustand";

import type { AutomationTemplate } from "./automationTemplates";

export type AutomationDialog =
  /** Null starts from an empty form. */
  | { readonly kind: "new"; readonly template: AutomationTemplate | null }
  | { readonly kind: "edit"; readonly task: ScheduledTask };

export const useAutomationStore = create<{ readonly dialog: AutomationDialog | null }>(() => ({
  dialog: null,
}));

export const openAutomationDialog = (dialog: AutomationDialog) =>
  useAutomationStore.setState({ dialog });
export const closeAutomationDialog = () => useAutomationStore.setState({ dialog: null });
