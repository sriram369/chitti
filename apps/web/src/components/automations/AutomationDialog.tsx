import type { ChittiAgentId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { type FormEvent, useState } from "react";

import { useChittiAgents } from "~/state/chittiAgents";
import { useMailAccounts } from "~/state/chittiMail";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { useDefaultAgentModel } from "../agents/AgentModelPicker";
import { FormError, FormField, FormFooter, useFormSave } from "../DialogForm";
import { openEmailDialog } from "../email/emailStore";
import { Alert, AlertAction, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import {
  type AutomationDays,
  agentOf,
  daysOf,
  weekdayLabel,
  weekdaysOf,
} from "./automations.logic";
import { closeAutomationDialog, useAutomationStore } from "./automationStore";
import type { AutomationTemplate } from "./automationTemplates";

const DAYS: ReadonlyArray<AutomationDays> = [
  "every",
  "weekdays",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "0",
];

export function AutomationDialogHost() {
  const dialog = useAutomationStore((state) => state.dialog);
  const { environmentId, active } = useChittiAgents();
  return (
    <Dialog
      open={dialog !== null && environmentId !== null && active.length > 0}
      onOpenChange={(open) => {
        if (!open) closeAutomationDialog();
      }}
    >
      <DialogPopup>
        {dialog === null || environmentId === null ? null : (
          <AutomationForm
            environmentId={environmentId}
            agents={active}
            task={dialog.kind === "edit" ? dialog.task : null}
            template={dialog.kind === "new" ? dialog.template : null}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function AutomationForm({
  environmentId,
  agents,
  task,
  template,
}: {
  readonly environmentId: EnvironmentId;
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly task: ScheduledTask | null;
  readonly template: AutomationTemplate | null;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const quiet = { reportFailure: false };
  const upsert = useAtomCommand(serverEnvironment.upsertScheduledTask, quiet);
  const openAgent = useAtomCommand(serverEnvironment.openChittiAgent, quiet);
  const modelSelection = useDefaultAgentModel(environmentId);
  const { saving, error, save } = useFormSave(closeAutomationDialog);
  const saved = task?.schedule.type === "fixed_time" ? task.schedule : null;
  const [title, setTitle] = useState(task?.title ?? (template === null ? "" : m(template.title)));
  const [prompt, setPrompt] = useState(
    task?.prompt ?? (template === null ? "" : m(template.prompt)),
  );
  const [agentId, setAgentId] = useState<ChittiAgentId | undefined>(
    ((task === null ? null : agentOf(task, agents)) ?? agents[0])?.id,
  );
  const [days, setDays] = useState<AutomationDays | null>(
    saved === null ? (template?.days ?? "weekdays") : daysOf(saved.weekdays),
  );
  const [timeOfDay, setTimeOfDay] = useState(
    saved?.timeOfDay.padStart(5, "0") ?? template?.timeOfDay ?? "09:00",
  );
  const agent = agents.find(({ id }) => id === agentId) ?? null;
  const emailReady = useEmailReady();
  const waitsForEmail = template?.needsEmail === true && emailReady !== "ready";
  const complete =
    title.trim() !== "" &&
    prompt.trim() !== "" &&
    timeOfDay !== "" &&
    agent !== null &&
    modelSelection !== null &&
    !waitsForEmail;

  const dayLabel = (value: AutomationDays) =>
    value === "every"
      ? gt`Every day`
      : value === "weekdays"
        ? gt`Monday to Friday`
        : weekdayLabel(Number(value), locale);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !complete) return;
    await save<unknown, unknown>(async () => {
      // An agent whose chat was deleted gets a new one, so there is somewhere to answer.
      const ready = await openAgent({ environmentId, input: { id: agent.id, modelSelection } });
      if (ready._tag === "Failure") return ready;
      const { projectId, threadId } = ready.value;
      if (projectId === null || threadId === null) return ready;
      const weekdays = days === null ? saved?.weekdays : weekdaysOf(days);
      return upsert({
        environmentId,
        input: {
          ...(task === null ? {} : { id: task.id, requireExisting: true }),
          title: title.trim(),
          prompt: prompt.trim(),
          enabled: task?.enabled ?? true,
          schedule: {
            type: "fixed_time",
            timeOfDay,
            ...(weekdays === undefined ? {} : { weekdays }),
            catchUp: true,
          },
          projectId,
          threadId,
          threadMode: "continue",
          sendMode: task?.sendMode ?? "queue",
          workspaceStrategy: { type: "root" },
          // The agent's chat keeps its own model and permissions. These only fill the record.
          modelSelection: task?.modelSelection ?? modelSelection,
          runtimeMode: task?.runtimeMode ?? "full-access",
          interactionMode: task?.interactionMode ?? "default",
        },
      });
    });
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>
          {template !== null ? (
            m(template.title)
          ) : task === null ? (
            <T>New automation</T>
          ) : (
            <T>Edit automation</T>
          )}
        </DialogTitle>
        <DialogDescription>
          {template !== null ? (
            m(template.description)
          ) : (
            <T>An agent does this by itself and answers in its chat.</T>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          {waitsForEmail ? <EmailNeeded state={emailReady} /> : null}
          {template !== null ? null : (
            <FormField id="automation-title" label={<T>Name</T>}>
              <Input
                id="automation-title"
                autoComplete="off"
                maxLength={100}
                placeholder={gt({ context: "example of an automation's name" })`Plan my week`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </FormField>
          )}
          <FormField id="automation-agent" label={<T>Who does it</T>}>
            <Select
              value={agentId ?? null}
              onValueChange={(next) => {
                if (next !== null) setAgentId(next);
              }}
            >
              <SelectTrigger id="automation-agent">
                <SelectValue>{agent === null ? null : <AgentName agent={agent} />}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {agents.map((each) => (
                  <SelectItem key={each.id} value={each.id}>
                    <AgentName agent={each} />
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="automation-days" label={<T>Days</T>}>
              <Select
                value={days}
                onValueChange={(next) => {
                  if (next !== null) setDays(next);
                }}
              >
                <SelectTrigger id="automation-days">
                  <SelectValue>
                    {days === null
                      ? (saved?.weekdays ?? []).map((day) => weekdayLabel(day, locale)).join(", ")
                      : dayLabel(days)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {DAYS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {dayLabel(value)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </FormField>
            <FormField id="automation-time" label={<T>Time</T>}>
              <Input
                id="automation-time"
                type="time"
                value={timeOfDay}
                onChange={(event) => setTimeOfDay(event.target.value)}
              />
            </FormField>
          </div>
          <FormField
            id="automation-prompt"
            label={<T>What to do</T>}
            hint={<T>Change it in your own words, as you would tell a colleague.</T>}
          >
            <Textarea
              id="automation-prompt"
              rows={6}
              maxLength={10_000}
              placeholder={gt`Look at my open work and suggest a plan for the week.`}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
          </FormField>
          <p className="text-muted-foreground text-xs">
            <T>Chitti has to be open. If your computer was asleep, it runs when you are back.</T>
          </p>
          {modelSelection === null ? (
            <FormError error={gt`Sign in to Claude or Codex in Settings first.`} />
          ) : (
            <FormError error={error} />
          )}
        </div>
      </DialogPanel>
      <FormFooter onCancel={closeAutomationDialog} saving={saving} complete={complete}>
        {task === null ? <T>Turn on</T> : <T>Save changes</T>}
      </FormFooter>
    </form>
  );
}

function AgentName({ agent }: { readonly agent: ChittiAgent }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <AgentAvatar avatar={agent.avatar} size="xs" />
      <span className="truncate" dir="auto">
        {agent.name}
      </span>
      <span className="truncate text-muted-foreground text-xs" dir="auto">
        {agent.designation}
      </span>
    </span>
  );
}

type EmailReady = "loading" | "not-connected" | "not-allowed" | "ready";

function useEmailReady(): EmailReady {
  const { data, accounts } = useMailAccounts();
  if (data === null) return "loading";
  if (accounts.length === 0) return "not-connected";
  return accounts.some(({ agentsMayRead }) => agentsMayRead) ? "ready" : "not-allowed";
}

function EmailNeeded({ state }: { readonly state: EmailReady }) {
  const navigate = useNavigate();
  if (state === "loading" || state === "ready") return null;
  const connected = state === "not-allowed";
  return (
    <Alert variant="info">
      <AlertDescription>
        {connected ? (
          <T>Your agents may not read your email yet.</T>
        ) : (
          <T>This one reads your email, so connect it first.</T>
        )}
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            closeAutomationDialog();
            openEmailDialog({ kind: connected ? "accounts" : "connect" });
            void navigate({ to: "/email" });
          }}
        >
          {connected ? <T>Let them read it</T> : <T>Connect your email</T>}
        </Button>
      </AlertAction>
    </Alert>
  );
}
