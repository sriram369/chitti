import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { T, useGT, useMessages, msg } from "gt-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { serverEnvironment } from "../../state/server";
import { useEnvironmentScopeDenied } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { agentAvatarToken, suggestedAgentAvatar } from "../agents/agentAvatar.logic";
import { AgentModelPicker, useDefaultAgentModel } from "../agents/AgentModelPicker";
import {
  AgentFaceFields,
  AgentNameFields,
  type AgentProfile,
  isAgentProfileComplete,
} from "../agents/AgentProfileFields";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { WelcomeActions } from "./WelcomeActions";

const JOB_IDEAS = [
  { id: "assistant", label: msg("Personal assistant") },
  { id: "research", label: msg("Research lead") },
  { id: "writer", label: msg("Writer") },
  { id: "planner", label: msg("Planner") },
];

/** The first agent, taking shape as it is chosen. `onHired` runs once it exists and has a chat. */
export function WelcomeHire({
  environmentId,
  agentCount,
  onHired,
  otherActions,
}: {
  readonly environmentId: EnvironmentId;
  readonly agentCount: number;
  // Resolves false when setup could not finish, so the person can press Hire again.
  readonly onHired: (agent: ChittiAgent) => Promise<boolean>;
  readonly otherActions: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const createAgent = useAtomCommand(serverEnvironment.createChittiAgent, { reportFailure: false });
  const defaultModel = useDefaultAgentModel(environmentId);
  const [profile, setProfile] = useState<AgentProfile>(() => ({
    name: "",
    designation: "",
    avatar: agentAvatarToken(suggestedAgentAvatar(agentCount)),
  }));
  const [pickedModel, setPickedModel] = useState<ModelSelection | null>(null);
  const [hiring, setHiring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pressing Hire again after setup failed to finish must not make a second agent.
  const hiredRef = useRef<ChittiAgent | null>(null);
  const model = pickedModel ?? defaultModel;
  const name = profile.name.trim();
  const denied = useEnvironmentScopeDenied(environmentId, AuthOrchestrationOperateScope);
  const ready = !denied && model !== null && isAgentProfileComplete(profile);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (hiring || !ready) return;
    setHiring(true);
    setError(null);
    if (hiredRef.current === null) {
      const result = await createAgent({
        environmentId,
        input: { ...profile, modelSelection: model, sayHello: true },
      });
      if (result._tag === "Failure") {
        setHiring(false);
        setError(
          thrownErrorMessage(squashAtomCommandFailure(result), m) ??
            gt`The agent could not be created. Try again.`,
        );
        return;
      }
      hiredRef.current = result.value;
    }
    if (!(await onHired(hiredRef.current))) setHiring(false);
  };

  return (
    <form className="flex flex-col gap-6" onSubmit={(event) => void submit(event)}>
      <div className="grid grid-cols-[minmax(0,1fr)] rounded-3xl bg-card text-left shadow-sm/5 md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="m-2 flex flex-col items-center justify-center gap-4 rounded-2xl bg-secondary/60 p-6 text-center">
          <span key={profile.avatar} className="flex motion-safe:animate-robot-pop">
            <AgentAvatar avatar={profile.avatar} size="xl" />
          </span>
          <div className="w-full min-w-0">
            <p className="truncate font-semibold text-foreground text-lg" dir="auto">
              {name || gt`Your new agent`}
            </p>
            <p className="min-h-5 truncate text-muted-foreground text-sm" dir="auto">
              {profile.designation.trim()}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 p-6">
          <AgentNameFields value={profile} onChange={setProfile} />
          <div
            role="group"
            aria-label={gt`Ideas for a designation`}
            className="-mt-2 flex flex-wrap gap-2"
          >
            {JOB_IDEAS.map(({ id, label }) => (
              <Button
                key={id}
                size="xs-pill"
                variant="secondary"
                onClick={() => setProfile({ ...profile, designation: m(label) })}
              >
                {m(label)}
              </Button>
            ))}
          </div>
          <AgentFaceFields value={profile} onChange={setProfile} />
          {denied ? (
            <p className="text-muted-foreground text-sm">
              <T>
                This device isn't allowed to add agents. Hire one on the computer Chitti runs on.
              </T>
            </p>
          ) : model === null ? (
            <p className="text-muted-foreground text-sm">
              <T>No model is ready. Go back and connect Claude or Codex.</T>
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="font-medium text-sm/4">
                <T>Model</T>
              </span>
              <div className="flex">
                <AgentModelPicker
                  environmentId={environmentId}
                  selection={model}
                  onChange={setPickedModel}
                  onLeave={() => undefined}
                />
              </div>
            </div>
          )}
        </div>
      </div>
      {error === null ? null : (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <WelcomeActions>
        {otherActions}
        <Button type="submit" size="xl" variant="accent" disabled={hiring || !ready}>
          {hiring
            ? gt`Getting ready…`
            : name
              ? gt({ context: "verb, adds this agent to the team" })`Hire ${{ name }}`
              : gt({ context: "verb, adds an agent to the team" })`Hire`}
        </Button>
      </WelcomeActions>
    </form>
  );
}
