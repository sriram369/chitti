import {
  CHITTI_AGENT_BRIEF_MAX_LENGTH,
  CHITTI_AGENT_INSTRUCTIONS_MAX_BYTES,
  ChittiAgentError,
  type ChittiAgent,
  type ChittiAgentInstructions,
} from "@t3tools/contracts/chittiAgent";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useAtomValue } from "@effect/atom-react";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages, Var } from "gt-react";
import { useEffect, useEffectEvent, useState, type FormEvent } from "react";

import { useChittiAgents } from "~/state/chittiAgents";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { SwitchField } from "../DialogForm";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { agentAvatarToken, suggestedAgentAvatar } from "@t3tools/shared/agentAvatar";
import { closeAgentDialog, useAgentDialogStore } from "./agentDialogStore";
import { AgentModelPicker, useDefaultAgentModel } from "./AgentModelPicker";
import {
  AgentProfileFields,
  isAgentProfileComplete,
  type AgentProfile,
} from "./AgentProfileFields";

/** Mounted once by the app shell; the sidebar and the chat header open it through the store. */
export function AgentDialogHost() {
  const dialog = useAgentDialogStore((state) => state.dialog);
  const { environmentId, all } = useChittiAgents();
  const editing =
    dialog?.kind === "edit" ? (all?.find((agent) => agent.id === dialog.agentId) ?? null) : null;
  const open = environmentId !== null && (dialog?.kind === "create" || editing !== null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeAgentDialog();
      }}
    >
      {environmentId === null ? null : editing ? (
        <DialogPopup className="max-w-4xl">
          <EditAgentForm key={editing.id} environmentId={environmentId} agent={editing} />
        </DialogPopup>
      ) : (
        <DialogPopup>
          {all === null ? null : (
            <CreateAgentForm environmentId={environmentId} agentCount={all.length} />
          )}
        </DialogPopup>
      )}
    </Dialog>
  );
}

function FormError({ message }: { readonly message: string }) {
  return (
    <Alert variant="error">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function CreateAgentForm({
  environmentId,
  agentCount,
}: {
  readonly environmentId: EnvironmentId;
  readonly agentCount: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const createAgent = useAtomCommand(serverEnvironment.createChittiAgent, { reportFailure: false });
  const defaultModel = useDefaultAgentModel(environmentId);
  const [profile, setProfile] = useState<AgentProfile>(() => ({
    name: "",
    designation: "",
    avatar: agentAvatarToken(suggestedAgentAvatar(agentCount)),
  }));
  const [brief, setBrief] = useState("");
  const [pickedModel, setPickedModel] = useState<ModelSelection | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const model = pickedModel ?? defaultModel;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || model === null || !isAgentProfileComplete(profile)) return;
    setSaving(true);
    setError(null);
    const result = await createAgent({
      environmentId,
      input: {
        ...profile,
        ...(brief.trim() ? { brief: brief.trim() } : {}),
        modelSelection: model,
      },
    });
    setSaving(false);
    if (result._tag === "Failure") {
      setError(
        thrownErrorMessage(squashAtomCommandFailure(result), m) ??
          gt`The agent could not be created. Try again.`,
      );
      return;
    }
    closeAgentDialog();
    const { threadId } = result.value;
    void navigate(
      threadId === null
        ? { to: "/agents" }
        : { to: "/$environmentId/$threadId", params: { environmentId, threadId } },
    );
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>
          <T>New agent</T>
        </DialogTitle>
        <DialogDescription>
          <T>Each agent has its own chat, its own folder and its own instructions.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <AgentProfileFields value={profile} onChange={setProfile} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="agent-brief">
            <T>What it does (optional)</T>
          </Label>
          <Textarea
            id="agent-brief"
            rows={3}
            maxLength={CHITTI_AGENT_BRIEF_MAX_LENGTH}
            placeholder={gt`Finds sources, checks facts and writes short summaries.`}
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm/4 font-medium">
            <T>Model</T>
          </span>
          {model === null ? (
            <p className="text-muted-foreground text-sm">
              <T>No model is ready. Sign in to Claude or Codex in Settings, then come back.</T>
            </p>
          ) : (
            <div className="flex items-center gap-2">
              <AgentModelPicker
                environmentId={environmentId}
                selection={model}
                onChange={setPickedModel}
                onLeave={closeAgentDialog}
              />
              <span className="text-muted-foreground text-xs">
                <T>You can switch at any time in the chat.</T>
              </span>
            </div>
          )}
        </div>
        {error === null ? null : <FormError message={error} />}
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={closeAgentDialog}>
          <T>Cancel</T>
        </Button>
        <Button
          type="submit"
          variant="accent"
          disabled={saving || model === null || !isAgentProfileComplete(profile)}
        >
          {saving ? <Spinner /> : null}
          <T>Create agent</T>
        </Button>
      </DialogFooter>
    </form>
  );
}

const isAgentError = Schema.is(ChittiAgentError);

type InstructionsState =
  | { readonly status: "loading" }
  | { readonly status: "failed"; readonly message: string }
  | { readonly status: "ready"; readonly saved: ChittiAgentInstructions; readonly draft: string };

function EditAgentForm({
  environmentId,
  agent,
}: {
  readonly environmentId: EnvironmentId;
  readonly agent: ChittiAgent;
}) {
  const gt = useGT();
  const m = useMessages();
  const quiet = { reportFailure: false };
  const readInstructions = useAtomCommand(serverEnvironment.readChittiAgentInstructions, quiet);
  const saveInstructions = useAtomCommand(serverEnvironment.saveChittiAgentInstructions, quiet);
  const updateAgent = useAtomCommand(serverEnvironment.updateChittiAgent, quiet);
  const [profile, setProfile] = useState<AgentProfile>({
    name: agent.name,
    designation: agent.designation,
    avatar: agent.avatar,
  });
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, quiet);
  const { projectId } = agent;
  const connectedApps =
    settings !== null &&
    resolveProjectSettings(settings, projectId).settings.enableAgentConnectedApps;
  const [pickedConnectedApps, setPickedConnectedApps] = useState<boolean | null>(null);
  const [instructions, setInstructions] = useState<InstructionsState>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);

  const read = () =>
    readInstructions({ environmentId, input: { id: agent.id } }).then((result): InstructionsState =>
      result._tag === "Success"
        ? { status: "ready", saved: result.value, draft: result.value.content }
        : {
            status: "failed",
            message:
              thrownErrorMessage(squashAtomCommandFailure(result), m) ??
              gt`The instructions could not be read.`,
          },
    );
  const reload = () => {
    setError(null);
    setInstructions({ status: "loading" });
    void read().then(setInstructions);
  };
  const readOnOpen = useEffectEvent(read);
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- reads the file from disk each time the dialog opens, because the agent or another editor may have changed it
  useEffect(() => {
    let closed = false;
    void readOnOpen().then((loaded) => {
      if (!closed) setInstructions(loaded);
    });
    return () => {
      closed = true;
    };
  }, []);

  const profileChanged =
    profile.name.trim() !== agent.name ||
    profile.designation.trim() !== agent.designation ||
    profile.avatar !== agent.avatar;
  const connectedAppsChanged =
    pickedConnectedApps !== null && pickedConnectedApps !== connectedApps;
  const instructionsChanged =
    instructions.status === "ready" && instructions.draft !== instructions.saved.content;
  const bytes =
    instructions.status === "ready" ? new TextEncoder().encode(instructions.draft).length : 0;
  const tooLong = bytes > CHITTI_AGENT_INSTRUCTIONS_MAX_BYTES;
  const canSave =
    !saving &&
    !tooLong &&
    isAgentProfileComplete(profile) &&
    (profileChanged || instructionsChanged || connectedAppsChanged);

  const fail = (cause: unknown) => {
    setSaving(false);
    setError({
      message: thrownErrorMessage(cause, m) ?? gt`The changes could not be saved. Try again.`,
      conflict: isAgentError(cause) && cause.reason === "conflict",
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);
    let applies: "next-message" | "after-current-work" = "next-message";
    // The instructions go first: a rename also edits that file, which would change its revision.
    if (instructionsChanged) {
      const result = await saveInstructions({
        environmentId,
        input: {
          id: agent.id,
          content: instructions.draft,
          expectedRevision: instructions.saved.revision,
        },
      });
      if (result._tag === "Failure") return fail(squashAtomCommandFailure(result));
      const { applies: when, ...saved } = result.value;
      applies = when;
      setInstructions({ status: "ready", saved, draft: saved.content });
    }
    if (profileChanged) {
      const result = await updateAgent({ environmentId, input: { id: agent.id, ...profile } });
      if (result._tag === "Failure") return fail(squashAtomCommandFailure(result));
    }
    if (connectedAppsChanged && settings !== null && projectId !== null) {
      const result = await updateSettings({
        environmentId,
        input: {
          patch: {
            projectSettingsOverrides: {
              [projectId]: {
                ...settings.projectSettingsOverrides[projectId],
                enableAgentConnectedApps: pickedConnectedApps,
              },
            },
          },
        },
      });
      if (result._tag === "Failure") return fail(squashAtomCommandFailure(result));
    }
    setSaving(false);
    closeAgentDialog();
    toastManager.add({
      type: "success",
      title: gt`Saved ${{ name: profile.name.trim() }}`,
      ...(instructionsChanged
        ? {
            description:
              applies === "next-message"
                ? gt`The new instructions apply from the next message.`
                : gt`The new instructions apply once the current work is done.`,
          }
        : {}),
    });
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>{agent.name}</DialogTitle>
        <DialogDescription>
          <T>Only this agent reads these instructions.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <AgentProfileFields value={profile} onChange={setProfile} />
            {settings === null || projectId === null ? null : (
              <SwitchField
                label={<T>Use my connected apps</T>}
                hint={
                  <T>
                    Gmail, Slack and others from your Claude or ChatGPT account. With full access it
                    can send and change things in them without asking you.
                  </T>
                }
                checked={pickedConnectedApps ?? connectedApps}
                onChange={setPickedConnectedApps}
              />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="agent-instructions">
                <T>Instructions</T>
              </Label>
              {/* oxlint-disable-next-line chitti/no-untranslated-copy -- file name */}
              <span className="font-mono text-muted-foreground text-xs">{"AGENTS.md"}</span>
            </div>
            {instructions.status === "loading" ? (
              <div className="flex min-h-80 items-center justify-center text-muted-foreground">
                <Spinner />
              </div>
            ) : instructions.status === "failed" ? (
              <div className="flex flex-col items-start gap-3">
                <FormError message={instructions.message} />
                <Button size="sm" variant="outline" onClick={reload}>
                  <T>Try again</T>
                </Button>
              </div>
            ) : (
              <Textarea
                id="agent-instructions"
                variant="editor"
                rows={16}
                spellCheck={false}
                aria-invalid={tooLong || undefined}
                value={instructions.draft}
                onChange={(event) =>
                  setInstructions({ ...instructions, draft: event.target.value })
                }
              />
            )}
            {tooLong ? (
              <p className="text-destructive-foreground text-xs">
                <T>
                  This is <Var>{Math.ceil(bytes / 1024)}</Var> KB. The limit is{" "}
                  <Var>{CHITTI_AGENT_INSTRUCTIONS_MAX_BYTES / 1024}</Var> KB.
                </T>
              </p>
            ) : null}
          </div>
        </div>
        {error === null ? null : (
          <div className="flex flex-col items-start gap-3">
            <FormError message={error.message} />
            {error.conflict ? (
              <Button size="sm" variant="outline" onClick={reload}>
                <T>Discard my text and load the saved file</T>
              </Button>
            ) : null}
          </div>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={closeAgentDialog}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" variant="accent" disabled={!canSave}>
          {saving ? <Spinner /> : null}
          <T>Save changes</T>
        </Button>
      </DialogFooter>
    </form>
  );
}
