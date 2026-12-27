import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProvider } from "@t3tools/contracts/server";
import { createModelSelection } from "@t3tools/shared/model";
import { useNavigate } from "@tanstack/react-router";

import { useEnvironmentSettings } from "~/hooks/useSettings";
import { getCustomModelOptionsByInstance } from "~/modelSelection";
import { providerInstanceEntriesFor } from "~/providerInstances";
import { useEnvironmentProvidersIgnoringCheckedAt } from "~/state/environments";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { resolveDefaultModelSettingsPresentation } from "../settings/ProjectDefaultsSettings.logic";

const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];

function useAgentProviders(environmentId: EnvironmentId) {
  const settings = useEnvironmentSettings(environmentId);
  const providers = useEnvironmentProvidersIgnoringCheckedAt().get(environmentId) ?? NO_PROVIDERS;
  return { settings, providers, entries: providerInstanceEntriesFor(providers, settings, null) };
}

/** The model a new agent starts with. Null while no provider on this computer is ready. */
export function useDefaultAgentModel(environmentId: EnvironmentId): ModelSelection | null {
  const input = useAgentProviders(environmentId);
  return resolveDefaultModelSettingsPresentation({ ...input, projectId: null }).selection;
}

export function AgentModelPicker({
  environmentId,
  selection,
  onChange,
  onLeave,
}: {
  readonly environmentId: EnvironmentId;
  readonly selection: ModelSelection;
  readonly onChange: (selection: ModelSelection) => void;
  readonly onLeave: () => void;
}) {
  const navigate = useNavigate();
  const { settings, providers, entries } = useAgentProviders(environmentId);
  return (
    <ProviderModelPicker
      environmentId={environmentId}
      activeInstanceId={selection.instanceId}
      model={selection.model}
      lockedProvider={null}
      instanceEntries={entries}
      modelOptionsByInstance={getCustomModelOptionsByInstance(
        settings,
        providers,
        selection.instanceId,
        selection.model,
      )}
      onOpenProviderSetup={(instanceId) => {
        onLeave();
        void navigate({ to: "/settings/providers", search: { environmentId, instanceId } });
      }}
      onInstanceModelChange={(instanceId, model) =>
        onChange(createModelSelection(instanceId, model))
      }
    />
  );
}
