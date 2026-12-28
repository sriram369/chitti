import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiMailAccount } from "@t3tools/contracts/chittiMail";
import * as Redacted from "effect/Redacted";
import { T } from "gt-react";
import { PlusIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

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
import { closeEmailDialog, openEmailDialog, useEmailStore } from "./emailStore";
import { AccountProblem } from "./AccountProblem";
import { ConnectEmail, Disconnected, NewCode } from "./ConnectEmail";
import { providerOf } from "./mailProviders";
import { useEmailActions } from "./useEmailActions";

export function EmailDialogHost() {
  const dialog = useEmailStore((state) => state.dialog);
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return (
    <Dialog
      // A click beside the window must not lose a code that the provider shows only once.
      disablePointerDismissal={dialog?.kind === "connect" || dialog?.kind === "password"}
      open={dialog !== null && environmentId !== null}
      onOpenChange={(open) => {
        if (!open) closeEmailDialog();
      }}
    >
      <DialogPopup>
        {dialog === null || environmentId === null ? null : dialog.kind === "connect" ? (
          <ConnectEmail environmentId={environmentId} />
        ) : dialog.kind === "password" ? (
          <NewPassword environmentId={environmentId} account={dialog.account} />
        ) : dialog.kind === "disconnected" ? (
          <Disconnected provider={dialog.provider} />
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

function NewPassword(props: {
  readonly environmentId: EnvironmentId;
  readonly account: ChittiMailAccount;
}) {
  const provider = providerOf(props.account);
  return provider === undefined ? (
    <PasswordForm {...props} />
  ) : (
    <NewCode {...props} provider={provider} />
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
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || password === "") return;
    await save(() =>
      update({
        environmentId,
        input: {
          id: account.id,
          password: Redacted.make(password),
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
        <FormField id="email-new-password" label={<T>Password</T>}>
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
  const provider = providerOf(account);
  const name = useCommitOnBlur(
    account.name,
    (next) => void actions?.changeAccount(account, { name: next }),
  );
  return (
    <li className="flex min-w-0 flex-col gap-4 border-border border-t py-5 first:border-t-0 first:pt-1 last:pb-1">
      <div className="min-w-0">
        <h3 className="truncate font-semibold text-sm">{account.email}</h3>
        {account.problem === "" ? null : (
          <p className="text-warning-foreground text-xs wrap-anywhere">
            <AccountProblem account={account} />
          </p>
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
          {provider === undefined ? <T>Change password</T> : <T>Make a new code</T>}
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
          {accounts.length === 0 ? <T>Connect your email</T> : <T>Connect another</T>}
        </Button>
      </DialogFooter>
    </>
  );
}
