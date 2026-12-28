import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiMailServer } from "@t3tools/contracts/chittiMail";
import { useNavigate } from "@tanstack/react-router";
import * as Redacted from "effect/Redacted";
import { T, useGT, Var } from "gt-react";
import { type FormEvent, type ReactNode, useState } from "react";

import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { FormError, FormField, useFormSave } from "../DialogForm";
import { Button } from "../ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { closeEmailDialog } from "./emailStore";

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

/** For a provider that is not in the list. The person has its details from there. */
export function ServersForm({
  environmentId,
  email,
  onBack,
}: {
  readonly environmentId: EnvironmentId;
  readonly email: string;
  readonly onBack: () => void;
}) {
  const navigate = useNavigate();
  const connect = useAtomCommand(serverEnvironment.chittiMailConnect, { reportFailure: false });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [imap, setImap] = useState<ServerDraft>({ host: "", port: "993", security: "tls" });
  const [smtp, setSmtp] = useState<ServerDraft>({ host: "", port: "465", security: "tls" });
  const { saving, error, save } = useFormSave(closeEmailDialog);
  const servers = { imap: readServer(imap), smtp: readServer(smtp) };
  const complete = password !== "" && servers.imap !== null && servers.smtp !== null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const { imap, smtp } = servers;
    if (saving || !complete || imap === null || smtp === null) return;
    const connected = await save(() =>
      connect({
        environmentId,
        input: {
          email,
          name: "",
          username,
          password: Redacted.make(password),
          imap,
          smtp,
          agentsMayRead: false,
        },
      }),
    );
    if (connected !== null) void navigate({ to: "/email" });
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>
          <T>
            Connect <Var>{email}</Var>
          </T>
        </DialogTitle>
        <DialogDescription>
          <T>
            Your provider's help pages have these details. The password stays in this computer's
            keychain.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <FormField
          id="email-password"
          label={<T>Password</T>}
          hint={<T>If your provider has app passwords, use one of those.</T>}
        >
          <Input
            id="email-password"
            type="password"
            autoFocus
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>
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
        <FormError error={error} />
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={onBack}>
          <T>Back</T>
        </Button>
        <Button type="submit" variant="accent" disabled={saving || !complete}>
          {saving ? <Spinner /> : null}
          {saving ? <T>Connecting</T> : <T>Connect</T>}
        </Button>
      </DialogFooter>
    </form>
  );
}
