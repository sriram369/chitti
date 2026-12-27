import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiMailAccount, ChittiMailServer } from "@t3tools/contracts/chittiMail";
import { useNavigate } from "@tanstack/react-router";
import * as Redacted from "effect/Redacted";
import { T, useGT, Var } from "gt-react";
import { PlusIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import { useCommitOnBlur } from "~/hooks/useCommitOnBlur";
import { useMailAccounts } from "~/state/chittiMail";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { FormError, FormField, FormFooter, SwitchField, useFormSave } from "../DialogForm";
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
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { closeEmailDialog, openEmailDialog, useEmailStore } from "./emailStore";
import { MAIL_PROVIDERS, type MailProvider } from "./mailProviders";
import { useEmailActions } from "./useEmailActions";

export function EmailDialogHost() {
  const dialog = useEmailStore((state) => state.dialog);
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return (
    <Dialog
      open={dialog !== null && environmentId !== null}
      onOpenChange={(open) => {
        if (!open) closeEmailDialog();
      }}
    >
      <DialogPopup>
        {dialog === null || environmentId === null ? null : dialog.kind === "connect" ? (
          <ConnectForm environmentId={environmentId} />
        ) : dialog.kind === "password" ? (
          <PasswordForm environmentId={environmentId} account={dialog.account} />
        ) : (
          <Accounts />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function AgentsMayRead({
  checked,
  onChange,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <SwitchField
      label={<T>Let agents read this account</T>}
      hint={
        <T>
          They can search and read it and write drafts, but never send. What an agent reads goes to
          the company behind its model.
        </T>
      }
      checked={checked}
      onChange={onChange}
    />
  );
}

function AppPasswordHint({ provider }: { readonly provider: MailProvider | undefined }) {
  return provider === undefined ? (
    <T>If your provider has app passwords, use one of those.</T>
  ) : (
    <>
      <T>
        <Var>{provider.name}</Var> wants an app password here, not your normal one.
      </T>{" "}
      <a
        href={provider.help}
        target="_blank"
        rel="noopener noreferrer"
        className="text-foreground underline underline-offset-2"
      >
        <T>How to make one</T>
      </a>
    </>
  );
}

interface ServerDraft {
  readonly host: string;
  readonly port: string;
  readonly security: ChittiMailServer["security"];
}

const readServer = ({ host, port, security }: ServerDraft): ChittiMailServer | null => {
  const number = Number(port);
  return host.trim() !== "" && Number.isInteger(number) && number >= 1 && number <= 65_535
    ? { host: host.trim(), port: number, security }
    : null;
};

function ServerFields({
  id,
  label,
  placeholder,
  value,
  onChange,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly placeholder: string;
  readonly value: ServerDraft;
  readonly onChange: (value: ServerDraft) => void;
}) {
  const gt = useGT();
  const security = {
    tls: gt({ context: "how a connection is encrypted" })`TLS`,
    starttls: gt({ context: "how a connection is encrypted" })`STARTTLS`,
    none: gt`Not encrypted`,
  };
  return (
    <FormField id={id} label={label}>
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_9rem]">
        <Input
          id={id}
          autoComplete="off"
          placeholder={placeholder}
          value={value.host}
          onChange={(event) => onChange({ ...value, host: event.target.value })}
        />
        <Input
          aria-label={gt({ context: "number of a network port" })`Port`}
          inputMode="numeric"
          autoComplete="off"
          value={value.port}
          onChange={(event) => onChange({ ...value, port: event.target.value })}
        />
        <div className="max-sm:col-span-2">
          <Select
            value={value.security}
            onValueChange={(next) => {
              if (next !== null) onChange({ ...value, security: next });
            }}
          >
            <SelectTrigger aria-label={gt`Encryption`}>
              <SelectValue>{security[value.security]}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {(["tls", "starttls", "none"] as const).map((option) => (
                <SelectItem key={option} value={option}>
                  {security[option]}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      </div>
    </FormField>
  );
}

const OTHER = "other";

function ConnectForm({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const navigate = useNavigate();
  const connect = useAtomCommand(serverEnvironment.chittiMailConnect, { reportFailure: false });
  const [providerId, setProviderId] = useState(MAIL_PROVIDERS[0]?.id ?? OTHER);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [imap, setImap] = useState<ServerDraft>({ host: "", port: "993", security: "tls" });
  const [smtp, setSmtp] = useState<ServerDraft>({ host: "", port: "465", security: "tls" });
  const [agentsMayRead, setAgentsMayRead] = useState(false);
  const { saving, error, save } = useFormSave(closeEmailDialog);
  const provider = MAIL_PROVIDERS.find(({ id }) => id === providerId);
  const servers =
    provider === undefined
      ? { imap: readServer(imap), smtp: readServer(smtp) }
      : { imap: provider.imap, smtp: provider.smtp };
  const complete =
    email.trim() !== "" && password !== "" && servers.imap !== null && servers.smtp !== null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const { imap, smtp } = servers;
    if (saving || !complete || imap === null || smtp === null) return;
    const connected = await save(() =>
      connect({
        environmentId,
        input: {
          email,
          name,
          username: provider === undefined ? username : "",
          // Providers show app passwords in groups, with spaces that are not part of them.
          password: Redacted.make(provider === undefined ? password : password.replace(/\s/g, "")),
          imap,
          smtp,
          agentsMayRead,
        },
      }),
    );
    if (connected !== null) void navigate({ to: "/email" });
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>
          <T>Connect an email account</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            The password stays in this computer's keychain. Chitti talks to your mail server and to
            nobody else.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="max-w-full overflow-x-auto">
          <ToggleGroup
            aria-label={gt`Email provider`}
            value={[providerId]}
            onValueChange={([next]) => {
              if (next !== undefined) setProviderId(next);
            }}
          >
            {MAIL_PROVIDERS.map((option) => (
              <Toggle key={option.id} value={option.id}>
                {option.name}
              </Toggle>
            ))}
            <Toggle value={OTHER}>
              <T context="an email provider that is not in the list">Other</T>
            </Toggle>
          </ToggleGroup>
        </div>
        {provider === undefined ? (
          <p className="text-muted-foreground text-xs">
            <T>
              Outlook and Microsoft 365 do not work yet, because Microsoft accepts no passwords from
              other apps.
            </T>
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="email-address" label={<T>Email address</T>}>
            <Input
              id="email-address"
              // The server checks it, and says why in the app's own words.
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>
          <FormField id="email-name" label={<T>Your name, as others see it</T>}>
            <Input
              id="email-name"
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
        </div>
        <FormField
          id="email-password"
          label={provider === undefined ? <T>Password</T> : <T>App password</T>}
          hint={<AppPasswordHint provider={provider} />}
        >
          <Input
            id="email-password"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        {provider === undefined ? (
          <>
            <FormField
              id="email-username"
              label={<T>User name</T>}
              hint={<T>Leave it empty when it is your email address.</T>}
            >
              <Input
                id="email-username"
                autoComplete="off"
                spellCheck={false}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </FormField>
            <ServerFields
              id="email-imap"
              label={<T>Incoming mail (IMAP)</T>}
              placeholder="imap.example.com"
              value={imap}
              onChange={setImap}
            />
            <ServerFields
              id="email-smtp"
              label={<T>Outgoing mail (SMTP)</T>}
              placeholder="smtp.example.com"
              value={smtp}
              onChange={setSmtp}
            />
          </>
        ) : null}
        <AgentsMayRead checked={agentsMayRead} onChange={setAgentsMayRead} />
        <FormError error={error} />
      </DialogPanel>
      <FormFooter onCancel={closeEmailDialog} saving={saving} complete={complete}>
        {saving ? <T>Connecting</T> : <T>Connect</T>}
      </FormFooter>
    </form>
  );
}

function PasswordForm({
  environmentId,
  account,
}: {
  readonly environmentId: EnvironmentId;
  readonly account: ChittiMailAccount;
}) {
  const update = useAtomCommand(serverEnvironment.chittiMailUpdateAccount, {
    reportFailure: false,
  });
  const [password, setPassword] = useState("");
  const { saving, error, save } = useFormSave(closeEmailDialog);
  const provider = MAIL_PROVIDERS.find(({ imap }) => imap.host === account.imap.host);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || password === "") return;
    await save(() =>
      update({
        environmentId,
        input: {
          id: account.id,
          password: Redacted.make(provider === undefined ? password : password.replace(/\s/g, "")),
        },
      }),
    );
  };
  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>
          <T>New password</T>
        </DialogTitle>
        <DialogDescription>{account.email}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <FormField
          id="email-new-password"
          label={provider === undefined ? <T>Password</T> : <T>App password</T>}
          hint={<AppPasswordHint provider={provider} />}
        >
          <Input
            id="email-new-password"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
        <FormError error={error} />
      </DialogPanel>
      <FormFooter onCancel={closeEmailDialog} saving={saving} complete={password !== ""}>
        {saving ? <T>Connecting</T> : <T>Save password</T>}
      </FormFooter>
    </form>
  );
}

function AccountCard({ account }: { readonly account: ChittiMailAccount }) {
  const id = useId();
  const actions = useEmailActions();
  const name = useCommitOnBlur(
    account.name,
    (next) => void actions?.changeAccount(account, { name: next }),
  );
  return (
    <li className="flex min-w-0 flex-col gap-4 border-border border-t py-5 first:border-t-0 first:pt-1 last:pb-1">
      <div className="min-w-0">
        <h3 className="truncate font-semibold text-sm">{account.email}</h3>
        {account.problem === "" ? null : (
          <p className="text-warning-foreground text-xs wrap-anywhere">{account.problem}</p>
        )}
      </div>
      <FormField id={id} label={<T>Your name, as others see it</T>}>
        <Input id={id} autoComplete="off" {...name} />
      </FormField>
      <AgentsMayRead
        checked={account.agentsMayRead}
        onChange={(agentsMayRead) => void actions?.changeAccount(account, { agentsMayRead })}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => openEmailDialog({ kind: "password", account })}
        >
          <T>Change password</T>
        </Button>
        <Button
          size="sm"
          variant="ghost-destructive"
          onClick={() => void actions?.disconnect(account)}
        >
          <T context="button, removes an email account from the app">Disconnect</T>
        </Button>
      </div>
    </li>
  );
}

function Accounts() {
  const { accounts } = useMailAccounts();
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Email accounts</T>
        </DialogTitle>
      </DialogHeader>
      <DialogPanel>
        {accounts.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            <T>No account is connected.</T>
          </p>
        ) : (
          <ul className="flex flex-col">
            {accounts.map((account) => (
              <AccountCard key={account.id} account={account} />
            ))}
          </ul>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button variant="outline" onClick={() => openEmailDialog({ kind: "connect" })}>
          <PlusIcon />
          {accounts.length === 0 ? <T>Connect an account</T> : <T>Connect another</T>}
        </Button>
      </DialogFooter>
    </>
  );
}
