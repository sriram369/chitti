import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ChittiMailAccount, ChittiMailError } from "@t3tools/contracts/chittiMail";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { ensureLocalApi } from "~/localApi";
import { useMailAccounts, useMailMessages } from "~/state/chittiMail";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { FormField } from "../DialogForm";
import { Alert, AlertAction, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { personName } from "./email.logic";
import { closeEmailDialog } from "./emailStore";
import { MAIL_PROVIDERS, type MailProvider, readCode } from "./mailProviders";
import { ServersForm } from "./ServersForm";
import { useEmailActions } from "./useEmailActions";

/** What the person types as the name of the code, so that they recognise it later. */
const CODE_NAME = "Chitti";
const EXAMPLE_CODE = "abcd efgh ijkl mnop";
const RETRY_FIRST_MS = 1_000;
const RETRY_LONGEST_MS = 64_000;

const openPage = (url: string) => void ensureLocalApi().shell.openExternal(url);

type Step =
  | { readonly at: "address" }
  | { readonly at: "ask" }
  | { readonly at: "microsoft" }
  | { readonly at: "servers" }
  | { readonly at: "code"; readonly provider: MailProvider }
  | { readonly at: "connected"; readonly id: ChittiMailAccount["id"] };

/** Connects a new mailbox, one question at a time. */
export function ConnectEmail({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const navigate = useNavigate();
  const { accounts } = useMailAccounts();
  const findHost = useAtomCommand(serverEnvironment.chittiMailFindHost, { reportFailure: false });
  const connect = useAtomCommand(serverEnvironment.chittiMailConnect, { reportFailure: false });
  const [step, setStep] = useState<Step>({ at: "address" });
  const [email, setEmail] = useState("");
  const [finding, setFinding] = useState(false);
  const address = email.trim();
  const known = accounts.some((account) => account.email.toLowerCase() === address.toLowerCase());
  const restart = () => setStep({ at: "address" });

  const find = async (event: FormEvent) => {
    event.preventDefault();
    if (finding || known || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return;
    setFinding(true);
    const found = await findHost({ environmentId, input: { email: address } });
    setFinding(false);
    const host = found._tag === "Success" ? found.value.host : null;
    if (host === "microsoft") {
      setStep({ at: "microsoft" });
      return;
    }
    const provider = MAIL_PROVIDERS.find(({ id }) => id === host);
    setStep(provider === undefined ? { at: "ask" } : { at: "code", provider });
  };

  switch (step.at) {
    case "address":
      return (
        <form className="contents" onSubmit={(event) => void find(event)}>
          <DialogHeader>
            <DialogTitle>
              <T>What's your email address?</T>
            </DialogTitle>
            <DialogDescription>
              <T>Gmail, iCloud, Yahoo and Fastmail take about a minute.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <FormField
              id="email-address"
              label={<T>Email address</T>}
              hint={
                known ? (
                  <span role="alert">
                    <T>This address is already connected.</T>
                  </span>
                ) : undefined
              }
            >
              <Input
                id="email-address"
                autoFocus
                size="lg"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </FormField>
          </DialogPanel>
          <DialogFooter>
            <Button variant="ghost" onClick={closeEmailDialog}>
              <T>Cancel</T>
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={finding || known || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)}
            >
              {finding ? <Spinner /> : null}
              <T>Continue</T>
            </Button>
          </DialogFooter>
        </form>
      );
    case "ask":
      return (
        <>
          <DialogHeader>
            <DialogTitle>
              <T>Who runs this email?</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Chitti can't tell from <Var>{address}</Var>. Choose where you read your mail today.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="grid grid-cols-2 gap-2">
              {MAIL_PROVIDERS.map((provider) => (
                <Button
                  key={provider.id}
                  variant="outline"
                  size="lg"
                  onClick={() => setStep({ at: "code", provider })}
                >
                  {provider.name}
                </Button>
              ))}
              <Button variant="outline" size="lg" onClick={() => setStep({ at: "microsoft" })}>
                {/* oxlint-disable-next-line chitti/no-untranslated-copy -- product name */}
                {"Outlook"}
              </Button>
              <Button variant="outline" size="lg" onClick={() => setStep({ at: "servers" })}>
                <T context="an email provider that is not in the list">Someone else</T>
              </Button>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="ghost" onClick={restart}>
              <T>Back</T>
            </Button>
          </DialogFooter>
        </>
      );
    case "microsoft":
      return (
        <>
          <DialogHeader>
            <DialogTitle>
              <T>Outlook is coming soon</T>
            </DialogTitle>
            <DialogDescription>
              <T>
                Microsoft runs the mail of <Var>{address}</Var>, and it doesn't let new apps in with
                a code. Chitti can't connect it yet.
              </T>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter variant="bare">
            <Button variant="ghost" onClick={closeEmailDialog}>
              <T>Close</T>
            </Button>
            <Button onClick={restart}>
              <T>Use another address</T>
            </Button>
          </DialogFooter>
        </>
      );
    case "servers":
      return (
        <ServersForm
          environmentId={environmentId}
          email={address}
          onBack={() => setStep({ at: "ask" })}
        />
      );
    case "connected":
      return <Connected id={step.id} email={address} />;
    default: {
      const { provider } = step;
      return (
        <CodeSteps
          key={provider.id}
          provider={provider}
          email={address}
          title={
            <T>
              Get a code from <Var>{provider.company}</Var>
            </T>
          }
          back={restart}
          send={(code) =>
            connect({
              environmentId,
              input: {
                email: address,
                // Read from their sent mail later.
                name: "",
                username: "",
                password: Redacted.make(code),
                imap: provider.imap,
                smtp: provider.smtp,
                agentsMayRead: false,
              },
            })
          }
          onDone={({ id }) => {
            setStep({ at: "connected", id });
            void navigate({ to: "/email" });
          }}
        />
      );
    }
  }
}

/** The same steps for an account whose code stopped working. Its mail and drafts stay. */
export function NewCode({
  environmentId,
  account,
  provider,
}: {
  readonly environmentId: EnvironmentId;
  readonly account: ChittiMailAccount;
  readonly provider: MailProvider;
}) {
  const gt = useGT();
  const update = useAtomCommand(serverEnvironment.chittiMailUpdateAccount, {
    reportFailure: false,
  });
  return (
    <CodeSteps
      provider={provider}
      email={account.email}
      title={
        <T>
          Make a new code at <Var>{provider.company}</Var>
        </T>
      }
      send={(code) =>
        update({ environmentId, input: { id: account.id, password: Redacted.make(code) } })
      }
      onDone={() => {
        closeEmailDialog();
        toastManager.add({
          type: "success",
          title: gt`${{ address: account.email }} is connected again`,
        });
      }}
    />
  );
}

function CodeSteps<A, E>({
  provider,
  email,
  title,
  back,
  send,
  onDone,
}: {
  readonly provider: MailProvider;
  readonly email: string;
  readonly title: ReactNode;
  readonly back?: () => void;
  readonly send: (code: string) => Promise<AtomCommandResult<A, E>>;
  readonly onDone: (value: A) => void;
}) {
  const m = useMessages();
  const [opened, setOpened] = useState(false);
  const open = () => {
    openPage(provider.page.url);
    setOpened(true);
  };
  if (opened) {
    return (
      <PasteCode
        provider={provider}
        email={email}
        onBack={() => setOpened(false)}
        send={send}
        onDone={onDone}
      />
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          <T>
            <Var>{provider.company}</Var> makes a separate code just for Chitti, so you never type
            your real password here.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_13rem]">
          <Instructions provider={provider} />
          <PagePicture provider={provider} />
        </div>
        <p className="rounded-xl bg-muted px-3.5 py-3 text-muted-foreground text-xs">
          <T>
            This code lets Chitti read and send your email. It's kept in this computer's keychain,
            not with us. An agent's email waits for your approval. You can cancel the code on{" "}
            <Var>{provider.company}</Var>'s page any time.
          </T>
        </p>
        {provider.needs === null ? null : (
          <p className="text-muted-foreground text-xs">{m(provider.needs)}</p>
        )}
        <NoCode provider={provider} />
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={back ?? closeEmailDialog}>
          {back === undefined ? <T>Cancel</T> : <T>Back</T>}
        </Button>
        <Button variant="outline" onClick={() => setOpened(true)}>
          <T>I have a code</T>
        </Button>
        <Button variant="accent" onClick={open}>
          <T>
            Open <Var>{provider.company}</Var>
          </T>
          <ExternalLinkIcon />
        </Button>
      </DialogFooter>
    </>
  );
}

function Instructions({ provider }: { readonly provider: MailProvider }) {
  const m = useMessages();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const steps: ReadonlyArray<readonly [string, ReactNode]> = [
    ...(provider.page.find === null ? [] : [["find", m(provider.page.find)] as const]),
    [
      "name",
      <span key="name" className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <T>
          Type <Var>{CODE_NAME}</Var> as the name
        </T>
        <Button size="xs" variant="outline" onClick={() => copyToClipboard(CODE_NAME)}>
          {isCopied ? <CheckIcon /> : <CopyIcon />}
          {isCopied ? <T>Copied</T> : <T>Copy</T>}
        </Button>
      </span>,
    ],
    [
      "press",
      <T key="press">
        Press <Var>{m(provider.page.button)}</Var>
      </T>,
    ],
    ["copy", <T key="copy">Copy the code it shows</T>],
  ];
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {steps.map(([key, text], index) => (
        <li key={key} className="flex gap-3">
          <span
            aria-hidden
            className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground font-semibold text-background text-xs tabular-nums"
          >
            {index + 1}
          </span>
          <span className="min-w-0">{text}</span>
        </li>
      ))}
    </ol>
  );
}

/** Our own drawing of the provider's page, so the person knows what to look for. */
function PagePicture({ provider: { page, company } }: { readonly provider: MailProvider }) {
  const gt = useGT();
  const m = useMessages();
  return (
    <div
      role="img"
      aria-label={gt`Drawing of the page at ${{ company }}: a field for the name, a button, and the code`}
      className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 text-xs shadow-sm"
    >
      <p className="font-semibold">{m(page.title)}</p>
      <div className="rounded-md border border-foreground/40 px-2 py-1">
        <p className="text-muted-foreground">{m(page.field)}</p>
        <p className="text-sm">{CODE_NAME}</p>
      </div>
      <p className="self-end rounded-full bg-foreground px-3 py-1 font-medium text-background">
        {m(page.button)}
      </p>
      <p className="rounded-md bg-muted px-2 py-2 text-center font-mono">{EXAMPLE_CODE}</p>
    </div>
  );
}

function NoCode({ provider }: { readonly provider: MailProvider }) {
  const m = useMessages();
  const { help, company } = provider;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group/no-code flex items-center gap-1 rounded-sm text-muted-foreground text-xs hover:text-foreground">
        <ChevronRightIcon className="size-3.5 group-data-panel-open/no-code:rotate-90" />
        <T>
          <Var>{company}</Var> says this isn't available
        </T>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="flex flex-col items-start gap-3 ps-5 pt-2 text-muted-foreground text-xs">
          <ul className="flex list-disc flex-col gap-1.5 ps-3.5">
            {help.reasons.map((reason) => (
              <li key={reason}>{m(reason)}</li>
            ))}
          </ul>
          {help.fix === undefined ? null : (
            <HelpButton label={m(help.fix.label)} url={help.fix.url} />
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function HelpButton({ label, url }: { readonly label: string; readonly url: string }) {
  return (
    <Button size="xs" variant="outline" onClick={() => openPage(url)}>
      {label}
      <ExternalLinkIcon />
    </Button>
  );
}

type Trying =
  | { readonly now: "waiting" }
  | { readonly now: "connecting" }
  /** No answer. The code is kept, and tried again by itself. */
  | { readonly now: "retrying" }
  | { readonly now: "refused"; readonly said: string | null }
  | { readonly now: "failed"; readonly message: string };

const isMailError = Schema.is(ChittiMailError);

function PasteCode<A, E>({
  provider,
  email,
  onBack,
  send,
  onDone,
}: {
  readonly provider: MailProvider;
  readonly email: string;
  readonly onBack: () => void;
  readonly send: (code: string) => Promise<AtomCommandResult<A, E>>;
  readonly onDone: (value: A) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [text, setText] = useState("");
  const [trying, setTrying] = useState<Trying>({ now: "waiting" });
  // Counts attempts, so an answer that comes after the code was changed or the window closed is void.
  const attempt = useRef(0);
  const wake = useRef<() => void>(() => {});
  const { company } = provider;
  const read = readCode(provider, text);

  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- Ends the waiting retry, which is outside React, when the window closes.
  useEffect(
    () => () => {
      attempt.current += 1;
      wake.current();
    },
    [],
  );

  const connect = async (code: string) => {
    const mine = ++attempt.current;
    wake.current();
    setTrying({ now: "connecting" });
    for (let wait = RETRY_FIRST_MS; ; wait = Math.min(wait * 2, RETRY_LONGEST_MS)) {
      const result = await send(code);
      if (mine !== attempt.current) return;
      if (result._tag === "Success") {
        onDone(result.value);
        return;
      }
      const error = squashAtomCommandFailure(result);
      const reason = isMailError(error) ? error.reason : "internal";
      const message = thrownErrorMessage(error, m) ?? gt`It could not be connected. Try again.`;
      if (reason === "refused") {
        const said = /The server said: (.+)$/.exec(message)?.[1] ?? null;
        setTrying({ now: "refused", said: said && /invalid/i.test(said) ? null : said });
        return;
      }
      if (reason !== "unreachable") {
        setTrying({ now: "failed", message });
        return;
      }
      setTrying({ now: "retrying" });
      // A little earlier or later each time, so many copies of Chitti don't come back together.
      const pause = wait * (0.75 + Math.random() / 2);
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, pause);
        wake.current = () => {
          window.clearTimeout(timer);
          resolve();
        };
      });
      if (mine !== attempt.current) return;
    }
  };

  const change = (next: string) => {
    setText(next);
    const read = readCode(provider, next);
    if (read.kind === "code") {
      void connect(read.code);
      return;
    }
    attempt.current += 1;
    wake.current();
    setTrying({ now: "waiting" });
  };

  const openAgain = (
    <Button size="sm" variant="outline" onClick={() => openPage(provider.page.url)}>
      <T>
        Open <Var>{company}</Var>
      </T>
      <ExternalLinkIcon />
    </Button>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Paste the code here</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            For <Var>{email}</Var>. Chitti connects by itself.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <Input
          aria-label={gt`Code from ${{ company }}`}
          // The provider shows the code only once, so the person has to be able to check it.
          type="text"
          size="code"
          font="mono"
          autoFocus
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={EXAMPLE_CODE}
          value={text}
          onChange={(event) => change(event.target.value)}
        />
        {read.kind === "other" ? (
          <Alert variant="error">
            <AlertDescription>
              <T>That looks like your normal password. You need the 16-letter code.</T>
            </AlertDescription>
            <AlertAction>{openAgain}</AlertAction>
          </Alert>
        ) : trying.now === "connecting" ? (
          <p role="status" className="flex items-center justify-center gap-2 text-sm">
            <Spinner />
            <T>
              Connecting to <Var>{company}</Var>
            </T>
          </p>
        ) : trying.now === "retrying" ? (
          <Alert variant="warning">
            <AlertDescription>
              <T>
                <Var>{company}</Var> can't be reached right now. Chitti keeps your code and tries
                again by itself.
              </T>
            </AlertDescription>
            <AlertAction>
              <Button size="sm" variant="outline" onClick={() => wake.current()}>
                <T>Try now</T>
              </Button>
            </AlertAction>
          </Alert>
        ) : trying.now === "refused" ? (
          <Alert variant="error">
            <AlertDescription>
              <T>
                <Var>{company}</Var> didn't accept that code. Copy it again, or make a new one.
              </T>
              {trying.said === null ? null : (
                <span className="text-xs wrap-anywhere">
                  <T>
                    <Var>{company}</Var> said: <Var>{trying.said}</Var>
                  </T>
                </span>
              )}
            </AlertDescription>
            <AlertAction>{openAgain}</AlertAction>
          </Alert>
        ) : trying.now === "failed" ? (
          <Alert variant="error">
            <AlertDescription>{trying.message}</AlertDescription>
            <AlertAction>
              <Button size="sm" variant="outline" onClick={() => change(text)}>
                <T>Try again</T>
              </Button>
            </AlertAction>
          </Alert>
        ) : (
          <p className="text-center text-muted-foreground text-xs">
            <T>With or without spaces, both work.</T>
          </p>
        )}
        <NoCode provider={provider} />
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={onBack}>
          <T>Back</T>
        </Button>
      </DialogFooter>
    </>
  );
}

/** Shows that it worked, with real mail, and only then asks about agents. */
function Connected({
  id,
  email,
}: {
  readonly id: ChittiMailAccount["id"];
  readonly email: string;
}) {
  const gt = useGT();
  const actions = useEmailActions();
  const { accounts } = useMailAccounts();
  const account = accounts.find((account) => account.id === id);
  const { data } = useMailMessages({ view: "inbox", accountId: id, search: "", limit: 3 });
  const newest = data?.messages ?? [];
  const looked = account !== undefined && account.syncedAt !== null;
  const allow = async () => {
    if (account !== undefined) await actions?.changeAccount(account, { agentsMayRead: true });
    closeEmailDialog();
  };
  return (
    <>
      <DialogHeader>
        <CheckCircle2Icon aria-hidden className="size-7 text-success-foreground" />
        <DialogTitle>
          <T>You're connected</T>
        </DialogTitle>
        <DialogDescription>{email}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <section
          aria-label={gt`Newest emails`}
          className="min-h-36 rounded-xl bg-muted px-3.5 py-1"
        >
          {newest.length > 0 ? (
            <ul className="divide-y divide-border">
              {newest.map((message) => (
                <li key={message.id} className="flex min-w-0 flex-col py-2 text-sm">
                  <span className="truncate font-medium" dir="auto">
                    {personName(message.from)}
                  </span>
                  <span className="truncate text-muted-foreground text-xs" dir="auto">
                    {message.subject || <T>No subject</T>}
                  </span>
                </li>
              ))}
            </ul>
          ) : looked ? (
            <p className="py-3 text-muted-foreground text-sm">
              <T>Your inbox is empty. New email shows up here by itself.</T>
            </p>
          ) : (
            <div role="status" aria-label={gt`Getting your newest emails`} className="py-3">
              <div className="flex flex-col gap-4">
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-4/5" />
                <Skeleton className="h-7 w-11/12" />
              </div>
            </div>
          )}
        </section>
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold text-sm">
            <T>May your agents read this inbox?</T>
          </h3>
          <p className="text-muted-foreground text-xs">
            <T>
              They can search it and write drafts, but never send. What an agent reads goes to the
              company behind its model. You can change this under Accounts.
            </T>
          </p>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="outline" onClick={() => void allow()} disabled={account === undefined}>
          <T>Let agents read it</T>
        </Button>
        <Button onClick={closeEmailDialog}>
          <T>Not now</T>
        </Button>
      </DialogFooter>
    </>
  );
}

/** Chitti forgot the code, but only the person can cancel it. */
export function Disconnected({ provider }: { readonly provider: MailProvider }) {
  const { company, page } = provider;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Disconnected</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            Chitti deleted the code and its copies of your email from this computer. The code itself
            still works until you remove it on <Var>{company}</Var>'s page.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <Button variant="ghost" onClick={closeEmailDialog}>
          <T>Done</T>
        </Button>
        <Button
          onClick={() => {
            openPage(page.url);
            closeEmailDialog();
          }}
        >
          <T>
            Open <Var>{company}</Var>
          </T>
          <ExternalLinkIcon />
        </Button>
      </DialogFooter>
    </>
  );
}
