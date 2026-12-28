import { useAtomValue } from "@effect/atom-react";
import type { ChittiAppChange } from "@t3tools/contracts/chittiApps";
import type { ChittiSuggestion } from "@t3tools/contracts/chittiCrm";
import type { ChittiMailDraft } from "@t3tools/contracts/chittiMail";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Link } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";
import {
  BlocksIcon,
  ContactRoundIcon,
  type LucideIcon,
  MailIcon,
  WorkflowIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { useChittiAgents } from "~/state/chittiAgents";
import { childThreadApprovalsAtom, environmentThreadDetails } from "~/state/threads";
import { AgentAvatar } from "../agents/AgentAvatar";
import { AppChangeItem } from "../apps/AppChangeItem";
import { ThreadApproval } from "../chat/ThreadApproval";
import { useRoomActions } from "../rooms/useRoomActions";
import { Button } from "../ui/button";
import type { DashboardWaiting } from "./dashboard.logic";
import { DashboardCard, DashboardTime } from "./DashboardCard";
import { type ChatIdentity, useChatIdentity } from "./useChatIdentity";
import type { WaitingWorkflow } from "./useWaitingWorkflows";

type WaitingRequest = Extract<DashboardWaiting, { kind: "request" }>;

function WaitingRow({
  face,
  name,
  caption,
  at,
  children,
}: Pick<ChatIdentity, "face" | "name" | "caption"> & {
  readonly at: string;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 gap-3 border-border border-t py-4 first:border-t-0 first:pt-1 last:pb-1">
      {face}
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate font-semibold" dir="auto">
            {name}
          </span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs" dir="auto">
            {caption}
          </span>
          <DashboardTime at={at} />
        </div>
        {children}
      </div>
    </li>
  );
}

function RequestNote({ request }: { readonly request: WaitingRequest["request"] }) {
  switch (request) {
    case "approval":
      return <T>Asks for your approval.</T>;
    case "input":
      return <T>Has a question for you.</T>;
    case "action":
      return <T>Waits for something only you can finish.</T>;
    case "request":
      return <T>A guest sent a message. Send it to the agent or dismiss it.</T>;
  }
}

/** The request in full where it can be answered here, otherwise the way to it. */
function Request({
  item: { thread, request },
  onOpen,
}: {
  readonly item: WaitingRequest;
  readonly onOpen: () => void;
}) {
  const ref: ScopedThreadRef = { environmentId: thread.environmentId, threadId: thread.id };
  const own = useAtomValue(environmentThreadDetails.pendingRequestsAtom(ref));
  const helpers = useAtomValue(childThreadApprovalsAtom(ref));
  const approvals = [
    ...(own?.approvals ?? []).map((approval) => ({ thread: ref, approval })),
    ...helpers,
  ];
  if (request === "approval" && approvals.length > 0) {
    return approvals.map((entry) => (
      <div key={entry.approval.requestId} className="rounded-2xl bg-background p-3 text-xs">
        <ThreadApproval thread={entry.thread} approval={entry.approval}>
          <Button size="sm" variant="ghost-muted" onClick={onOpen}>
            <T>Open chat</T>
          </Button>
        </ThreadApproval>
      </div>
    ));
  }
  const questions = request === "input" ? (own?.userInputs ?? []) : [];
  return (
    <>
      {questions.length === 0 ? (
        <p className="text-muted-foreground">
          <RequestNote request={request} />
        </p>
      ) : (
        questions.flatMap((input) =>
          input.questions.map((question) => (
            <p
              key={`${input.requestId}:${question.id}`}
              className="whitespace-pre-wrap wrap-anywhere"
              dir="auto"
            >
              {question.question}
            </p>
          )),
        )
      )}
      <Button size="sm" className="self-start" onClick={onOpen}>
        {request === "input" ? <T>Answer</T> : <T>Open chat</T>}
      </Button>
    </>
  );
}

function GoOnButton({ item }: { readonly item: Extract<DashboardWaiting, { kind: "paused" }> }) {
  const actions = useRoomActions(item.environmentId);
  return (
    <Button size="sm" variant="outline" onClick={() => void actions.goOn(item.room)}>
      <T>Let them go on</T>
    </Button>
  );
}

function WaitingChat({
  item,
  identity,
}: {
  readonly item: DashboardWaiting;
  readonly identity: ChatIdentity;
}) {
  const { open, ...shown } = identity;
  return (
    <WaitingRow {...shown} at={item.at}>
      {item.kind === "request" ? (
        <Request item={item} onOpen={open} />
      ) : (
        <>
          <p className="text-muted-foreground wrap-anywhere" dir="auto">
            {item.kind === "paused" ? (
              <T>The agents paused and wait for you.</T>
            ) : (
              (item.reason ?? <T>It stopped before it was done.</T>)
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={item.kind === "paused" ? "default" : "outline"}
              onClick={open}
            >
              {item.kind === "paused" ? <T>Open room</T> : <T>See what happened</T>}
            </Button>
            {item.kind === "paused" ? <GoOnButton item={item} /> : null}
          </div>
        </>
      )}
    </WaitingRow>
  );
}

/** One row for all of them: each is answered in the CRM, beside the customer it is about. */
function SuggestionsRow({
  suggestions,
  oldest,
}: {
  readonly suggestions: ReadonlyArray<ChittiSuggestion>;
  readonly oldest: ChittiSuggestion;
}) {
  const gt = useGT();
  const count = suggestions.length;
  return (
    <WaitingRow
      face={<IconFace icon={ContactRoundIcon} />}
      name={gt({ context: "customer relationship management" })`CRM`}
      caption={gt`Suggested by your agents`}
      at={new Date(oldest.createdAt).toISOString()}
    >
      <p>
        {gt`${plural(
          { count },
          {
            one: part`${{ count }} change to your customers waits for your answer.`,
            other: part`${{ count }} changes to your customers wait for your answer.`,
          },
        )}`}
      </p>
      <Button
        size="sm"
        className="self-start"
        render={<Link to="/crm" search={{ tab: "suggestions" }} />}
      >
        <T>Review</T>
      </Button>
    </WaitingRow>
  );
}

/** One row for all of them: each is read, changed and sent on the Email page. */
function DraftsRow({
  drafts,
  oldest,
}: {
  readonly drafts: ReadonlyArray<ChittiMailDraft>;
  readonly oldest: ChittiMailDraft;
}) {
  const gt = useGT();
  const count = drafts.length;
  return (
    <WaitingRow
      face={<IconFace icon={MailIcon} />}
      name={gt`Email`}
      caption={gt`Waits for your approval`}
      at={new Date(oldest.updatedAt).toISOString()}
    >
      <p>
        {gt`${plural(
          { count },
          {
            one: part`${{ count }} draft waits for you to check and send it.`,
            other: part`${{ count }} drafts wait for you to check and send them.`,
          },
        )}`}
      </p>
      <Button
        size="sm"
        className="self-start"
        render={
          <Link
            to="/email"
            search={{ view: "drafts", compose: count === 1 ? oldest.id : undefined }}
          />
        }
      >
        <T>Review</T>
      </Button>
    </WaitingRow>
  );
}

function AppChangeRow({ change }: { readonly change: ChittiAppChange }) {
  const gt = useGT();
  const { environmentId, all } = useChittiAgents();
  const agent = all?.find(({ id }) => id === change.agentId) ?? null;
  return (
    <WaitingRow
      face={agent === null ? <IconFace icon={BlocksIcon} /> : <AgentAvatar avatar={agent.avatar} />}
      name={agent?.name ?? gt`An agent in a thread`}
      caption={agent?.designation ?? ""}
      at={new Date(change.createdAt).toISOString()}
    >
      <AppChangeItem change={change}>
        {environmentId === null ? null : (
          <Button
            size="sm"
            variant="ghost-muted"
            render={
              <Link
                to="/$environmentId/$threadId"
                params={{ environmentId, threadId: change.threadId }}
              />
            }
          >
            <T>Open chat</T>
          </Button>
        )}
      </AppChangeItem>
    </WaitingRow>
  );
}

function IconFace({ icon: Icon }: { readonly icon: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    >
      <Icon className="size-5" />
    </span>
  );
}

export function NeedsYou({
  waiting,
  appChanges,
  workflows,
  suggestions,
  drafts,
}: {
  readonly waiting: ReadonlyArray<DashboardWaiting>;
  readonly appChanges: ReadonlyArray<ChittiAppChange>;
  readonly workflows: ReadonlyArray<WaitingWorkflow>;
  readonly suggestions: ReadonlyArray<ChittiSuggestion>;
  /** Newest first. */
  readonly drafts: ReadonlyArray<ChittiMailDraft>;
}) {
  const gt = useGT();
  const identityOf = useChatIdentity();
  const oldest = suggestions[0];
  const oldestDraft = drafts.at(-1);
  return (
    <DashboardCard title={<T>Needs you</T>}>
      {waiting.length +
        appChanges.length +
        workflows.length +
        suggestions.length +
        drafts.length ===
      0 ? (
        <p className="text-muted-foreground text-sm">
          <T>Nothing is waiting for you.</T>
        </p>
      ) : (
        <ul className="flex flex-col">
          {waiting.map((item) => (
            <WaitingChat key={item.key} item={item} identity={identityOf(item)} />
          ))}
          {appChanges.map((change) => (
            <AppChangeRow key={change.id} change={change} />
          ))}
          {workflows.map((item) => (
            <WaitingRow
              key={item.key}
              face={<IconFace icon={WorkflowIcon} />}
              name={item.title}
              caption={gt`Workflow`}
              at={item.at}
            >
              <p className="wrap-anywhere" dir="auto">
                {item.question ?? item.detail ?? <T>This run is paused.</T>}
              </p>
              <Button
                size="sm"
                className="self-start"
                render={
                  <Link to="/workflows" search={{ env: item.environmentId, run: item.runId }} />
                }
              >
                {item.question === null ? <T>Open run</T> : <T>Answer</T>}
              </Button>
            </WaitingRow>
          ))}
          {oldest === undefined ? null : (
            <SuggestionsRow suggestions={suggestions} oldest={oldest} />
          )}
          {oldestDraft === undefined ? null : <DraftsRow drafts={drafts} oldest={oldestDraft} />}
        </ul>
      )}
    </DashboardCard>
  );
}
