import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  ChittiMailAccount,
  ChittiMailDraft,
  ChittiMailDraftFields,
} from "@t3tools/contracts/chittiMail";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { T, useGT, useMessages, Var } from "gt-react";
import { BotIcon, FileIcon, PaperclipIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { requestConfirmDialog } from "~/confirmDialog";
import { formatBytes } from "~/lib/formatBytes";
import { useChittiAgents } from "~/state/chittiAgents";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import { DraftSaver } from "./email.logic";
import { useEmailStore } from "./emailStore";
import { IconAction } from "./MessageReader";
import { useEmailActions } from "./useEmailActions";

type Fields = Pick<ChittiMailDraft, keyof ChittiMailDraftFields>;

function Line({
  id,
  label,
  action,
  children,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 border-border border-b py-1">
      <label htmlFor={id} className="w-14 shrink-0 text-muted-foreground text-sm">
        {label}
      </label>
      <div className="min-w-0 flex-1 text-base sm:text-sm">{children}</div>
      {action}
    </div>
  );
}

function AgentNote({ draft }: { readonly draft: ChittiMailDraft }) {
  const { all } = useChittiAgents();
  const agent = all?.find(({ id }) => id === draft.agentId);
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-2xl bg-background p-3 text-sm">
      {agent === undefined ? (
        <BotIcon aria-hidden className="size-8 shrink-0 p-1.5 text-muted-foreground" />
      ) : (
        <AgentAvatar avatar={agent.avatar} size="sm" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-xs">
          {agent === undefined ? (
            <T>An agent wrote this. It goes out only when you press Send.</T>
          ) : (
            <T>
              <Var>{agent.name}</Var> wrote this. It goes out only when you press Send.
            </T>
          )}
        </p>
        <p className="wrap-anywhere" dir="auto">
          {draft.reason}
        </p>
      </div>
    </div>
  );
}

/** Give it the draft's id as its key. What is typed here is saved as it is typed. */
export function DraftEditor({
  environmentId,
  draft,
  accounts,
  back,
}: {
  readonly environmentId: EnvironmentId;
  readonly draft: ChittiMailDraft;
  readonly accounts: ReadonlyArray<ChittiMailAccount>;
  readonly back: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const actions = useEmailActions();
  const saveDraft = useAtomCommand(serverEnvironment.chittiMailSaveDraft, { reportFailure: false });
  const ids = { from: useId(), to: useId(), cc: useId(), bcc: useId(), subject: useId() };
  const bodyId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [fields, setFields] = useState<Fields>(draft);
  const [copies, setCopies] = useState(draft.cc !== "" || draft.bcc !== "");
  const [problem, setProblem] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startIn] = useState(() =>
    useEmailStore.getState().started?.id !== draft.id ? null : draft.to === "" ? "to" : "body",
  );
  const [saver] = useState(
    () =>
      new DraftSaver<Fields>(async (changed) => {
        const result = await saveDraft({ environmentId, input: { id: draft.id, fields: changed } });
        const reason =
          result._tag === "Success"
            ? null
            : (thrownErrorMessage(squashAtomCommandFailure(result), m) ??
              gt`The draft could not be saved.`);
        setProblem(reason);
        return reason === null;
      }),
  );
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- Leaving the page saves the last words without waiting for the pause.
  useEffect(() => () => void saver.flush(), [saver]);
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- Only the element itself can put the caret above the older email instead of below it.
  useEffect(() => {
    if (startIn !== "body") return;
    const body = document.getElementById(bodyId);
    if (body instanceof HTMLTextAreaElement) {
      body.focus();
      body.setSelectionRange(0, 0);
    }
  }, [bodyId, startIn]);

  const change = (next: Partial<Fields>) => {
    setFields({ ...fields, ...next });
    saver.change(next);
  };
  const sending = starting || draft.status === "sending";
  const account = accounts.find(({ id }) => id === fields.accountId);

  const send = async () => {
    if (draft.status === "unsure") {
      const confirmed = await requestConfirmDialog(
        gt`This email may have gone out already. Send it again anyway?`,
      );
      if (confirmed !== true) return;
    }
    setStarting(true);
    setProblem(null);
    if (await saver.flush()) {
      setProblem((await actions?.send(draft, fields.to || fields.cc || fields.bcc)) ?? null);
    }
    setStarting(false);
  };
  const attach = async (files: ReadonlyArray<File>) => {
    if (files.length === 0 || sending) return;
    setAttaching(true);
    await actions?.attach(draft, files);
    setAttaching(false);
  };

  const text = (field: "to" | "cc" | "bcc" | "subject") => ({
    id: ids[field],
    unstyled: true,
    autoComplete: "off",
    value: fields[field],
    onChange: (event: { readonly target: { readonly value: string } }) =>
      change({ [field]: event.target.value }),
  });

  return (
    <form
      aria-label={gt`Email draft`}
      className="flex min-h-full min-w-0 flex-col gap-3 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        void attach([...event.dataTransfer.files]);
      }}
    >
      <div className="flex min-w-0 items-center gap-1">
        {back}
        <h2 className="min-w-0 flex-1 truncate font-semibold text-base" dir="auto">
          {fields.subject || <T>New email</T>}
        </h2>
        <IconAction
          icon={Trash2Icon}
          label={gt`Delete draft`}
          onClick={() => void actions?.deleteDraft(draft)}
        />
      </div>
      {draft.byAgent ? <AgentNote draft={draft} /> : null}
      {problem !== null || draft.status === "failed" ? (
        <Alert variant="error">
          <AlertDescription>{problem ?? draft.problem}</AlertDescription>
        </Alert>
      ) : draft.status === "unsure" ? (
        <Alert variant="warning">
          <AlertDescription>{draft.problem}</AlertDescription>
        </Alert>
      ) : null}
      <fieldset disabled={sending} className="flex min-w-0 flex-1 flex-col">
        {accounts.length < 2 ? null : (
          <Line id={ids.from} label={<T context="who sends an email">From</T>}>
            <Select
              value={fields.accountId}
              onValueChange={(accountId) => {
                if (accountId !== null) change({ accountId });
              }}
            >
              <SelectTrigger id={ids.from} size="sm" variant="ghost">
                <SelectValue>{account?.email}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {accounts.map(({ id, email }) => (
                  <SelectItem key={id} value={id}>
                    {email}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Line>
        )}
        <Line
          id={ids.to}
          label={<T context="who an email goes to">To</T>}
          action={
            copies ? null : (
              <Button size="xs" variant="ghost-muted" onClick={() => setCopies(true)}>
                <T context="button, shows the fields for people who get a copy">Cc and Bcc</T>
              </Button>
            )
          }
        >
          <Input {...text("to")} autoFocus={startIn === "to"} />
        </Line>
        {copies ? (
          <>
            <Line id={ids.cc} label={<T context="who gets a copy of an email">Cc</T>}>
              <Input {...text("cc")} />
            </Line>
            <Line id={ids.bcc} label={<T context="who gets a hidden copy of an email">Bcc</T>}>
              <Input {...text("bcc")} />
            </Line>
          </>
        ) : null}
        <Line id={ids.subject} label={<T>Subject</T>}>
          <Input {...text("subject")} />
        </Line>
        <Textarea
          id={bodyId}
          variant="message"
          unstyled
          className="mt-3 flex min-h-48 flex-1"
          aria-label={gt`Email text`}
          value={fields.body}
          onChange={(event) => change({ body: event.target.value })}
        />
      </fieldset>
      {draft.files.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2">
          {draft.files.map((file) => (
            <li
              key={file.id}
              className="flex min-w-0 max-w-full items-center gap-2 rounded-lg bg-background py-1 ps-2.5 pe-1 text-sm"
            >
              <FileIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate" dir="auto">
                {file.name}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {formatBytes(file.size)}
              </span>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                disabled={sending}
                aria-label={gt`Remove ${{ name: file.name }}`}
                onClick={() => void actions?.detach(draft, file)}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="sticky bottom-0 flex items-center gap-2 bg-card py-2">
        <Button type="submit" variant="accent" disabled={sending || attaching}>
          {sending ? <Spinner /> : <SendIcon />}
          {sending ? (
            <T>Sending</T>
          ) : draft.status === "open" ? (
            <T context="button, sends an email">Send</T>
          ) : (
            <T>Send again</T>
          )}
        </Button>
        <Button
          variant="ghost"
          disabled={sending || attaching}
          onClick={() => picker.current?.click()}
        >
          {attaching ? <Spinner /> : <PaperclipIcon />}
          <T>Attach files</T>
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void attach([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
      </div>
    </form>
  );
}
