import {
  CHITTI_MAIL_PAGE_MAX_LENGTH,
  type ChittiMailAccount,
  type ChittiMailDraft,
  type ChittiMailMessage,
} from "@t3tools/contracts/chittiMail";
import { Link } from "@tanstack/react-router";
import { T, useGT, useLocale, Var } from "gt-react";
import { PaperclipIcon, StarIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useChittiAgents } from "~/state/chittiAgents";
import { DashboardTime } from "../dashboard/DashboardCard";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { otherSide, personName } from "./email.logic";
import type { EmailSearch } from "./emailSearch";

export const EMAIL_PAGE_LENGTH = 100;

/** What a list shows while it loads, fails or has nothing. */
export function EmailListBody({
  loading,
  error,
  onRetry,
  empty,
  children,
}: {
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
  /** Shown in place of the list. Null when there are rows. */
  readonly empty: ReactNode;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  return (
    <>
      {error === null ? null : (
        <div className="p-3">
          <Alert variant="error">
            <AlertDescription>
              {error}
              <Button size="sm" variant="outline" className="self-start" onClick={onRetry}>
                <T>Try again</T>
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}
      {!loading ? (
        empty === null ? (
          <ul className="flex flex-col gap-0.5 p-2">{children}</ul>
        ) : (
          <p className="p-5 text-muted-foreground text-sm">{empty}</p>
        )
      ) : error === null ? (
        <div role="status" aria-label={gt`Loading`} className="flex flex-col gap-5 p-5">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-9 w-11/12" />
        </div>
      ) : null}
    </>
  );
}

function Row({
  search,
  selected,
  onOpen,
  title,
  at,
  strong = false,
  subject,
  snippet,
  marks,
}: {
  readonly search: EmailSearch;
  readonly selected: boolean;
  readonly onOpen?: () => void;
  readonly title: ReactNode;
  readonly at: number;
  readonly strong?: boolean;
  readonly subject: string;
  readonly snippet: ReactNode;
  readonly marks?: ReactNode;
}) {
  return (
    <li>
      <Link
        to="/email"
        search={search}
        aria-current={selected ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          selected ? "bg-accent" : "hover:bg-accent/50",
        )}
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate", strong && "font-semibold")} dir="auto">
            {title}
          </span>
          <DashboardTime at={new Date(at).toISOString()} />
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("min-w-0 flex-1 truncate", strong && "font-medium")} dir="auto">
            {subject || (
              <span className="text-muted-foreground">
                <T>No subject</T>
              </span>
            )}
          </span>
          {marks}
        </span>
        <span className="truncate text-muted-foreground text-xs" dir="auto">
          {snippet || " "}
        </span>
      </Link>
    </li>
  );
}

export function MessageRow({
  message,
  search,
  selected,
  onOpen,
}: {
  readonly message: ChittiMailMessage;
  readonly search: EmailSearch;
  readonly selected: boolean;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const people = new Intl.ListFormat(locale, { type: "unit" }).format(
    otherSide(message).map(personName),
  );
  return (
    <Row
      search={{ ...search, message: message.id }}
      selected={selected}
      onOpen={onOpen}
      title={
        <>
          {message.unread ? (
            <span
              role="img"
              aria-label={gt({ context: "emails that were not read yet" })`Unread`}
              className="me-2 inline-block size-2 rounded-full bg-foreground align-middle"
            />
          ) : null}
          {message.folder === "sent" ? (
            <T>
              To <Var>{people}</Var>
            </T>
          ) : (
            people
          )}
        </>
      }
      at={message.date}
      strong={message.unread}
      subject={message.subject}
      snippet={message.snippet}
      marks={
        <>
          {message.hasFiles ? (
            <PaperclipIcon
              role="img"
              aria-label={gt`Has files`}
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          ) : null}
          {message.starred ? (
            <StarIcon
              role="img"
              aria-label={gt({ context: "emails marked with a star" })`Starred`}
              className="size-3.5 shrink-0 fill-warning text-warning"
            />
          ) : null}
        </>
      }
    />
  );
}

function DraftNote({ draft }: { readonly draft: ChittiMailDraft }) {
  const { all } = useChittiAgents();
  const agent = all?.find(({ id }) => id === draft.agentId);
  switch (draft.status) {
    case "sending":
      return <T>Sending…</T>;
    case "failed":
      return (
        <span className="text-destructive-foreground">
          <T>Not sent</T>
        </span>
      );
    case "unsure":
      return (
        <span className="text-warning-foreground">
          <T>May have been sent</T>
        </span>
      );
    case "open":
      if (!draft.byAgent) return draft.body.trim().split("\n")[0];
      return agent === undefined ? (
        <T>Written by an agent. Waits for you.</T>
      ) : (
        <T>
          Written by <Var>{agent.name}</Var>. Waits for you.
        </T>
      );
  }
}

export function DraftRow({
  draft,
  selected,
}: {
  readonly draft: ChittiMailDraft;
  readonly selected: boolean;
}) {
  return (
    <Row
      search={{ view: "drafts", compose: draft.id }}
      selected={selected}
      title={
        draft.to || (
          <span className="text-muted-foreground">
            <T>To nobody yet</T>
          </span>
        )
      }
      at={draft.updatedAt}
      strong={draft.byAgent}
      subject={draft.subject}
      snippet={<DraftNote draft={draft} />}
    />
  );
}

export function ShowMore({
  shown,
  count,
  onMore,
}: {
  readonly shown: number;
  readonly count: number;
  readonly onMore: () => void;
}) {
  return shown < count && shown < CHITTI_MAIL_PAGE_MAX_LENGTH ? (
    <div className="flex justify-center pb-3">
      <Button size="sm" variant="ghost-muted" onClick={onMore}>
        <T>Show more</T>
      </Button>
    </div>
  ) : null;
}

/** The first look at a mailbox takes a moment, and an empty list would look wrong until then. */
export const isFirstLook = (accounts: ReadonlyArray<ChittiMailAccount>) =>
  accounts.some(({ syncedAt, problem }) => syncedAt === null && problem === "");
