import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useBlocker } from "@tanstack/react-router";
import { part, plural, T, useGT, useMessages, Var } from "gt-react";
import { Fragment, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { isElectron } from "../../env";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { PRIVACY_POLICY_URL } from "../../legalLinks";
import { cn } from "../../lib/utils";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { completeOnboarding } from "../../onboarding/firstRun";
import { useProjectScans } from "../../onboarding/useProjectScans";
import {
  StoredWelcomeImportSelection,
  WELCOME_STEP_KEY,
  type WelcomeImportSelection,
  welcomeImportSelectionKey,
  WelcomeStep,
} from "../../onboarding/welcomeState";
import { useChittiAgents } from "../../state/chittiAgents";
import { useEnvironmentIdentities } from "../../state/environments";
import { managedTelemetryOffMessage, useManagedPolicy } from "../../state/managedPolicy";
import { useTelemetryOffMessage } from "../settings/TelemetrySettings";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useWelcomeAgents, WelcomeAgents } from "./WelcomeAgents";
import { WelcomeActions } from "./WelcomeActions";
import { WelcomeHire } from "./WelcomeHire";
import {
  FoundProjects,
  UsageAccessChoice,
  useFindProjects,
  useImportSourcesLabel,
  useProjectImport,
} from "./WelcomeProjects";
import { WelcomeRobot } from "./WelcomeRobot";

/** Where setup ends: the first agent's chat, or an imported project. */
export type WelcomeLanding = ScopedThreadRef | ScopedProjectRef;

const COUNTED_STEPS = ["connect", "projects", "hire"] as const;

/**
 * First-run setup for one computer: say hello, connect an agent CLI, bring in projects, and hire
 * the first agent, who then writes first. Every step can be skipped. `part` opens one step alone,
 * as Settings and a chat banner do.
 */
export function WelcomePage({
  environmentId,
  onDone,
  onCancel,
  part: onlyPart,
  setupInstanceId,
}: {
  readonly environmentId: EnvironmentId;
  readonly onDone: (landing?: WelcomeLanding) => void | Promise<void>;
  // Leaves without importing or finishing setup, such as back to Settings.
  readonly onCancel?: (() => void) | undefined;
  readonly part?: "connect" | "projects" | undefined;
  // An agent to start setting up on arrival, such as from a chat banner's Set up button.
  readonly setupInstanceId?: ProviderInstanceId | undefined;
}) {
  const environments = useEnvironmentIdentities();
  const gt = useGT();
  const label =
    environments.find((environment) => environment.environmentId === environmentId)?.label ??
    gt`this computer`;
  // Kept until setup finishes, so a visit to Settings or a restart comes back to the same step.
  const [storedStep, storeStep] = useLocalStorage(WELCOME_STEP_KEY, "hello", WelcomeStep);
  // The page keeps its own copy, so a failed write (a full quota) cannot hold setup on one step.
  const [currentStep, setCurrentStep] = useState(storedStep);
  const setStep = (next: WelcomeStep) => {
    setCurrentStep(next);
    storeStep(next);
  };
  const step = onlyPart ?? currentStep;
  const { readyCount } = useWelcomeAgents(environmentId);
  const agentReady = readyCount > 0;
  const { count: importSourceCount, label: importSources } = useImportSourcesLabel(environmentId);
  const {
    all: chittiAgents,
    error: chittiAgentsError,
    refresh: refreshChittiAgents,
  } = useChittiAgents();
  const [storedSelection, storeSelection] = useLocalStorage(
    welcomeImportSelectionKey(environmentId),
    null,
    StoredWelcomeImportSelection,
  );
  // Agent history is read only after the user asks: a saved selection or the Settings import shortcut.
  const [scanRequested, setScanRequested] = useState(
    () => storedSelection !== null || onlyPart === "projects",
  );
  const scans = useProjectScans(scanRequested ? [environmentId] : []);
  const scan = scans[0];
  const { includeUsage, setIncludeUsage, find } = useFindProjects(environmentId, () =>
    setScanRequested(true),
  );
  // The page keeps its own copy, so a failed write (a full quota) cannot undo a choice.
  const [importSelection, setImportSelectionState] = useState(storedSelection);
  const setImportSelection = (next: WelcomeImportSelection | null) => {
    setImportSelectionState(next);
    storeSelection(next);
  };
  const [isImporting, setIsImporting] = useState(false);
  // True while leaving would drop an import, a new agent, or the landing.
  const holdPageRef = useRef(false);
  useBlocker({
    shouldBlockFn: () => {
      if (!holdPageRef.current) return false;
      toastManager.add({
        id: "welcome-finishing",
        type: "info",
        title: gt`Finishing setup`,
        description: gt`One moment.`,
      });
      return true;
    },
    // Electron cancels a quit silently when unload is blocked. A later visit resumes the import.
    enableBeforeUnload: false,
  });

  const finishingPromiseRef = useRef<Promise<boolean> | null>(null);
  const finish = (landing?: WelcomeLanding) => {
    if (finishingPromiseRef.current !== null) return finishingPromiseRef.current;
    holdPageRef.current = true;
    const completion = completeOnboarding()
      .then(async () => {
        toastManager.close("welcome-not-saved");
        // Release before onDone so its own navigation is not blocked.
        holdPageRef.current = false;
        await onDone(landing);
        storeStep("hello");
        return true;
      })
      .catch(() => {
        holdPageRef.current = false;
        toastManager.add({
          id: "welcome-not-saved",
          type: "error",
          title: gt`Could not finish setup`,
          description: gt`Your settings could not be saved. Try again.`,
        });
        return false;
      })
      .finally(() => {
        finishingPromiseRef.current = null;
      });
    finishingPromiseRef.current = completion;
    return completion;
  };

  const leaveProjects = async (projectRef?: ScopedProjectRef) => {
    if (onlyPart === "projects") return finish(projectRef);
    holdPageRef.current = false;
    setIsImporting(false);
    setStep("hire");
    return true;
  };
  const projectImport = useProjectImport({
    scans,
    importSelection,
    onImportSelectionChange: setImportSelection,
    isImporting,
    setIsImporting,
    holdPageRef,
    onDone: async (projectRef, importWarning, importedThreadCount = 0) => {
      if (!(await leaveProjects(projectRef))) return false;
      setImportSelection(null);
      if (importWarning) {
        toastManager.add({
          type: "warning",
          title: gt`Some history was not imported`,
          description: importWarning,
          timeout: 0,
        });
      } else if (importedThreadCount > 0) {
        toastManager.add({
          type: "success",
          title: gt`${plural(
            { count: importedThreadCount },
            {
              one: part`Imported ${{ count: importedThreadCount }} thread`,
              other: part`Imported ${{ count: importedThreadCount }} threads`,
            },
          )}`,
        });
      }
      return true;
    },
  });
  const selected = projectImport.canWrite ? projectImport.selected : [];
  const importSelected = () => {
    // Stored now, so after a restart mid-import these stay checked even once they exist.
    projectImport.setSelectedKeys(new Set(selected.map((candidate) => candidate.key)));
    void projectImport.runImport(selected);
  };

  const cancelable = onCancel !== undefined;
  const cancel = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    if (isImporting || holdPageRef.current) return;
    onCancel?.();
  });
  // On window so popups and the sign-in terminal, which handle Escape on document, go first.
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- listens for Escape anywhere on the page, including with nothing focused
  useEffect(() => {
    if (!cancelable) return;
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [cancelable]);

  const back = (to: WelcomeStep) => (
    <Button
      size="xl"
      variant="ghost-muted"
      disabled={isImporting}
      onClick={() => (onlyPart === undefined ? setStep(to) : onCancel?.())}
    >
      <T context="verb, leaves without importing">Back</T>
    </Button>
  );
  const leaveHire = (
    <>
      {back(importSourceCount > 0 ? "projects" : "connect")}
      <Button size="xl" variant="ghost-muted" onClick={() => void finish()}>
        <T>Not now</T>
      </Button>
    </>
  );

  const content = () => {
    switch (step) {
      case "hello":
        return (
          <StepFrame
            step={step}
            robot={<WelcomeRobot mood="waking" size="lg" />}
            title={gt`Hi, I'm Chitti.`}
            description={gt`Let's build your team of AI agents. It takes about a minute.`}
          >
            <WelcomeActions>
              <Button size="xl" variant="accent" onClick={() => setStep("connect")}>
                <T>Let's go</T>
              </Button>
              <Button size="xl" variant="ghost-muted" onClick={() => void finish()}>
                <T>Skip setup</T>
              </Button>
            </WelcomeActions>
            <TelemetryNotice environmentId={environmentId} />
          </StepFrame>
        );
      case "connect":
        return (
          <StepFrame
            step={step}
            counted={onlyPart === undefined}
            robot={<WelcomeRobot mood={agentReady ? "happy" : "awake"} />}
            title={agentReady ? gt`You're connected.` : gt`Connect your AI.`}
            description={
              agentReady
                ? gt`You can add or change this at any time in Settings.`
                : gt`I work with the Claude or ChatGPT plan you already have. One is enough.`
            }
          >
            <WelcomeAgents
              environmentId={environmentId}
              label={label}
              setupInstanceId={setupInstanceId}
              onImportSourceEnabled={() => scan?.refresh()}
            />
            <WelcomeActions>
              {onlyPart === undefined || cancelable ? back("hello") : null}
              {agentReady ? (
                <Button
                  size="xl"
                  variant="accent"
                  onClick={() => {
                    if (onlyPart === undefined) {
                      setStep(importSourceCount > 0 ? "projects" : "hire");
                    } else if (onCancel === undefined) void finish();
                    else onCancel();
                  }}
                >
                  {onlyPart === undefined
                    ? gt({ context: "verb, goes to the next step" })`Continue`
                    : gt({ context: "verb, closes the page" })`Done`}
                </Button>
              ) : onlyPart === undefined ? (
                <Button size="xl" variant="ghost-muted" onClick={() => void finish()}>
                  <T>Skip for now</T>
                </Button>
              ) : null}
            </WelcomeActions>
          </StepFrame>
        );
      case "projects": {
        const looking =
          scan !== undefined && scan.isPending && projectImport.candidates.length === 0;
        const found = projectImport.candidates.length;
        const failed = scan !== undefined && scan.error !== null && found === 0;
        const skip = (
          <Button
            size="xl"
            variant="ghost-muted"
            disabled={isImporting}
            onClick={() => void leaveProjects()}
          >
            {scan === undefined || found > 0 ? gt`Not now` : gt`Skip`}
          </Button>
        );
        return (
          <StepFrame
            step={step}
            counted={onlyPart === undefined}
            robot={<WelcomeRobot mood={looking ? "looking" : found > 0 ? "happy" : "awake"} />}
            title={
              scan === undefined
                ? gt`Bring in your projects?`
                : looking
                  ? gt`Looking for your projects…`
                  : found > 0
                    ? gt`${plural(
                        { count: found },
                        {
                          one: part`I found ${{ count: found }} project you've worked on.`,
                          other: part`I found ${{ count: found }} projects you've worked on.`,
                        },
                      )}`
                    : failed
                      ? gt`I couldn't look.`
                      : gt`I didn't find any projects.`
            }
            description={
              scan === undefined ? (
                <T>
                  I can read your <Var>{importSources}</Var> history on this computer to find what
                  you've worked on. I only look if you say yes.
                </T>
              ) : looking ? (
                <T>
                  Reading your <Var>{importSources}</Var> history.
                </T>
              ) : found > 0 ? (
                gt`Bring them in, with their latest chats?`
              ) : failed ? (
                gt`Try again, or add projects later.`
              ) : (
                gt`That's fine. You can add one at any time.`
              )
            }
          >
            {scan === undefined ? (
              <UsageAccessChoice checked={includeUsage} onChange={setIncludeUsage} />
            ) : (
              <FoundProjects scan={scan} projectImport={projectImport} isImporting={isImporting} />
            )}
            <WelcomeActions>
              {onlyPart === undefined || cancelable ? back("connect") : null}
              {onlyPart === undefined ? skip : null}
              {scan === undefined ? (
                <Button size="xl" variant="accent" onClick={() => void find()}>
                  <T>Yes, find them</T>
                </Button>
              ) : found > 0 ? (
                <Button
                  size="xl"
                  variant="accent"
                  disabled={isImporting || selected.length === 0}
                  onClick={importSelected}
                >
                  {isImporting
                    ? gt`Bringing them in…`
                    : selected.length === 0
                      ? gt`Bring them in`
                      : gt`${plural(
                          { count: selected.length },
                          {
                            one: part`Bring in ${{ count: selected.length }} project`,
                            other: part`Bring in ${{ count: selected.length }} projects`,
                          },
                        )}`}
                </Button>
              ) : null}
            </WelcomeActions>
          </StepFrame>
        );
      }
      case "hire":
        return (
          <StepFrame
            step={step}
            counted
            wide
            title={
              (chittiAgents?.length ?? 0) === 0 ? gt`Hire your first agent.` : gt`Hire an agent.`
            }
            description={gt`Give it a face, a name and a job. You can change all of it later.`}
          >
            {chittiAgents === null ? (
              <>
                {chittiAgentsError === null ? null : (
                  <Alert variant="error">
                    <AlertDescription>
                      <T>Your agents could not be loaded</T>
                    </AlertDescription>
                  </Alert>
                )}
                <WelcomeActions>
                  {leaveHire}
                  {chittiAgentsError === null ? null : (
                    <Button size="xl" variant="accent" onClick={refreshChittiAgents}>
                      <T>Try again</T>
                    </Button>
                  )}
                </WelcomeActions>
              </>
            ) : (
              <WelcomeHire
                environmentId={environmentId}
                agentCount={chittiAgents.length}
                onHired={(agent) =>
                  finish(
                    agent.threadId === null
                      ? undefined
                      : scopeThreadRef(environmentId, agent.threadId),
                  )
                }
                otherActions={leaveHire}
              />
            )}
          </StepFrame>
        );
    }
  };

  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt`Welcome`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        {/* The desktop window only moves where CSS opts in, so keep a titlebar strip. */}
        {isElectron ? <WorkspacePageHeader electron /> : null}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-gutter-both">
          {/* Keyed, so each step starts fresh: its animation plays and focus moves to its heading. */}
          <Fragment key={step}>{content()}</Fragment>
        </div>
      </div>
    </SidebarInset>
  );
}

function StepFrame({
  step,
  robot = null,
  title,
  description,
  counted = false,
  wide = false,
  children,
}: {
  readonly step: WelcomeStep;
  readonly robot?: ReactNode;
  readonly title: string;
  readonly description: ReactNode;
  // Shows how far along setup is.
  readonly counted?: boolean;
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const position = COUNTED_STEPS.findIndex((candidate) => candidate === step);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- moves focus to the new step's heading, so the keyboard and a screen reader start there
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  const hello = step === "hello";
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-1 flex-col items-center px-6 pt-6 pb-10",
        wide ? "max-w-3xl" : "max-w-2xl",
      )}
    >
      {counted ? (
        <div className="mb-8 flex gap-1.5">
          <span className="sr-only">
            {gt`Step ${{ step: position + 1 }} of ${{ total: COUNTED_STEPS.length }}`}
          </span>
          {COUNTED_STEPS.map((candidate, index) => (
            <span
              key={candidate}
              aria-hidden
              className={cn(
                "h-1 w-8 rounded-full motion-safe:transition-colors",
                index <= position ? "bg-foreground" : "bg-border",
              )}
            />
          ))}
        </div>
      ) : null}
      <div className="my-auto flex w-full flex-col items-center gap-7">
        {robot}
        <div
          className={cn(
            "flex flex-col gap-2 text-center",
            hello ? "motion-safe:animate-welcome-title" : "motion-safe:animate-welcome-in",
          )}
        >
          <h1
            ref={headingRef}
            tabIndex={-1}
            className={cn(
              "font-semibold text-balance text-foreground tracking-tight outline-none",
              hello ? "text-4xl" : "text-2xl",
            )}
          >
            {title}
          </h1>
          <p className="mx-auto max-w-lg text-balance text-muted-foreground">{description}</p>
        </div>
        <div
          className={cn(
            "flex w-full flex-col gap-6",
            hello ? "motion-safe:animate-welcome-body" : "motion-safe:animate-welcome-in",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function TelemetryNotice({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const messages = useMessages();
  const telemetryOffHere = useTelemetryOffMessage();
  const telemetryOff =
    managedTelemetryOffMessage(useManagedPolicy(environmentId), messages) ?? telemetryOffHere;
  return (
    <p className="text-center text-2xs leading-relaxed text-muted-foreground">
      {telemetryOff === undefined ? (
        <T>
          Chitti collects pseudonymous product usage data to improve the app. To change the level or
          turn it off, open Settings. For details, see the <PrivacyPolicyLink />.
        </T>
      ) : (
        <>
          {telemetryOff}{" "}
          <T>
            See the <PrivacyPolicyLink />.
          </T>
        </>
      )}
    </p>
  );
}

function PrivacyPolicyLink() {
  return (
    <a
      className="underline decoration-current/40 underline-offset-2 hover:text-foreground"
      href={PRIVACY_POLICY_URL}
      target="_blank"
      rel="noreferrer noopener"
    >
      <T>privacy policy</T>
    </a>
  );
}
