import type { ChittiSuggestion } from "@t3tools/contracts/chittiCrm";
import { formatMoney } from "@t3tools/shared/money";
import { T, useLocale, useMessages, Var } from "gt-react";
import { BotIcon } from "lucide-react";
import { useState } from "react";

import { useChittiAgents } from "~/state/chittiAgents";
import { AgentAvatar } from "../agents/AgentAvatar";
import { DashboardTime } from "../dashboard/DashboardCard";
import { Button } from "../ui/button";
import { formatDay, type SuggestedField, suggestedFields } from "./crm.logic";
import { FIELD_LABELS, STAGE_LABELS } from "./crmLabels";
import { useCrmActions } from "./useCrmActions";

function Headline({ suggestion: { change, customer } }: { readonly suggestion: ChittiSuggestion }) {
  const locale = useLocale();
  const name = customer?.name ?? "";
  switch (change.kind) {
    case "addCustomer":
      return (
        <T>
          Add <Var>{change.customer.name}</Var> as a customer
        </T>
      );
    case "updateCustomer":
      return (
        <T>
          Change <Var>{name}</Var>
        </T>
      );
    case "addPayment": {
      const { amount, currency, status, day } = change.payment;
      const money = formatMoney(amount, currency, locale);
      const on = formatDay(day, locale);
      return status === "paid" ? (
        <T>
          Add a payment for <Var>{name}</Var>: <Var>{money}</Var>, paid <Var>{on}</Var>
        </T>
      ) : (
        <T>
          Add a payment for <Var>{name}</Var>: <Var>{money}</Var>, due <Var>{on}</Var>
        </T>
      );
    }
  }
}

function FieldChange({ field, before, after }: SuggestedField) {
  const m = useMessages();
  const locale = useLocale();
  const shown = (value: string) =>
    value === ""
      ? value
      : field === "stage"
        ? m(STAGE_LABELS[value as keyof typeof STAGE_LABELS])
        : field === "nextStepOn"
          ? formatDay(value, locale)
          : value;
  return (
    <>
      <dt className="text-muted-foreground">{m(FIELD_LABELS[field])}</dt>
      <dd className="min-w-0 whitespace-pre-wrap wrap-anywhere" dir="auto">
        {before === "" ? null : (
          <>
            <del className="text-muted-foreground">{shown(before)}</del>{" "}
          </>
        )}
        {after === "" ? (
          <span className="text-muted-foreground">
            <T>Empty</T>
          </span>
        ) : (
          <ins className="no-underline">{shown(after)}</ins>
        )}
      </dd>
    </>
  );
}

/** One suggestion in full, with who made it and why. */
export function SuggestionItem({ suggestion }: { readonly suggestion: ChittiSuggestion }) {
  const { all } = useChittiAgents();
  const actions = useCrmActions();
  const [answering, setAnswering] = useState(false);
  const agent = all?.find(({ id }) => id === suggestion.agentId) ?? null;
  const fields = suggestedFields(suggestion);
  const { change } = suggestion;
  const answer = async (act: "accept" | "decline") => {
    if (actions === null) return;
    setAnswering(true);
    await actions[act](suggestion);
    setAnswering(false);
  };
  return (
    <article className="flex min-w-0 gap-3">
      {agent === null ? (
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <BotIcon className="size-5" />
        </span>
      ) : (
        <AgentAvatar avatar={agent.avatar} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate font-semibold" dir="auto">
            {agent?.name ?? <T>An agent in a thread</T>}
          </span>
          <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs" dir="auto">
            {agent?.designation}
          </span>
          <DashboardTime at={new Date(suggestion.createdAt).toISOString()} />
        </div>
        <p className="font-medium wrap-anywhere">
          <Headline suggestion={suggestion} />
        </p>
        {change.kind === "addPayment" ? (
          <p className="wrap-anywhere" dir="auto">
            {change.payment.description}
          </p>
        ) : fields.length === 0 ? null : (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-2xl bg-background p-3 text-xs">
            {fields.map((row) => (
              <FieldChange key={row.field} {...row} />
            ))}
          </dl>
        )}
        <p className="text-muted-foreground wrap-anywhere" dir="auto">
          {suggestion.reason}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={answering} onClick={() => void answer("accept")}>
            <T>Accept</T>
          </Button>
          <Button
            size="sm"
            variant="ghost-muted"
            disabled={answering}
            onClick={() => void answer("decline")}
          >
            <T>Decline</T>
          </Button>
        </div>
      </div>
    </article>
  );
}
