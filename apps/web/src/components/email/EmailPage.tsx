import { useAtomValue } from "@effect/atom-react";
import type { ChittiMailAccountId } from "@t3tools/contracts/baseSchemas";
import {
  CHITTI_MAIL_PAGE_MAX_LENGTH,
  type ChittiMailAccount,
  type ChittiMailDraft,
  type ChittiMailMessage,
} from "@t3tools/contracts/chittiMail";
import { formatCount } from "@t3tools/shared/usageFormat";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ArrowLeftIcon, MailIcon, PenLineIcon, SearchIcon, UserRoundIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useMailAccounts, useMailDrafts, useMailMessages } from "~/state/chittiMail";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { useDebouncedValue } from "~/state/queries";
import { Alert, AlertAction, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { RefreshIcon } from "../ui/refresh-icon";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AccountProblem } from "./AccountProblem";
import { DraftEditor } from "./DraftEditor";
import { withOpenMessage } from "./email.logic";
import { EmailDialogHost } from "./EmailDialogs";
import { VIEW_LABELS } from "./emailLabels";
import {
  DraftRow,
  EMAIL_PAGE_LENGTH,
  EmailListBody,
  isFirstLook,
  MessageRow,
  ShowMore,
} from "./EmailList";
import { EMAIL_VIEWS, type EmailSearch, type EmailView } from "./emailSearch";
import { openEmailDialog, useEmailStore } from "./emailStore";
import { providerOf } from "./mailProviders";
import { IconAction, MessageReader } from "./MessageReader";
import { useEmailActions } from "./useEmailActions";

export function EmailPage() {
  const gt = useGT();
  const { data, accounts, error, refresh } = useMailAccounts();
  return (
    <SidebarInset
      {...workspaceAreaProps("email", 1, gt`Email`)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      {data === null ? (
        error === null ? null : (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyTitle>
                <T>Your email could not be loaded</T>
              </EmptyTitle>
              <EmptyDescription>{error}</EmptyDescription>
              <Button className="mt-5" onClick={refresh}>
                <T>Try again</T>
              </Button>
            </EmptyHeader>
          </Empty>
        )
      ) : accounts.length === 0 ? (
        <NoAccounts />
      ) : (
        <Mailbox accounts={accounts} />
      )}
      <EmailDialogHost />
    </SidebarInset>
  );
}

function NoAccounts() {
  return (
    <Empty size="hero" className="flex-1">
      <EmptyHeader className="max-w-md">
        <EmptyMedia variant="icon">
          <MailIcon />
        </EmptyMedia>
        <EmptyTitle>
          <T>Your inbox, right here</T>
        </EmptyTitle>
        <EmptyDescription>
          <T>
            Read and answer your mail here, and let agents write drafts for you if you want. An
            agent's email waits for your approval.
          </T>
        </EmptyDescription>
        <Button
          variant="accent"
          className="mt-5"
          onClick={() => openEmailDialog({ kind: "connect" })}
        >
          <T>Connect your email</T>
        </Button>
      </EmptyHeader>
    </Empty>
  );
}

/** A lost connection breaks every account in the same way, and that is said once. */
function AccountProblems({ accounts }: { readonly accounts: ReadonlyArray<ChittiMailAccount> }) {
  const actions = useEmailActions();
  const locale = useLocale();
  const broken = accounts.filter(({ problem }) => problem !== "");
  return broken.map((first) => {
    const group = first.signedOut
      ? [first]
      : broken.filter(({ signedOut, problem }) => !signedOut && problem === first.problem);
    if (group[0] !== first) return null;
    return (
      <Alert key={first.id} variant="warning">
        <AlertDescription>
          <span className="wrap-anywhere">
            {new Intl.ListFormat(locale, { type: "unit" }).format(group.map(({ email }) => email))}
            {": "}
            <AccountProblem account={first} />
          </span>
        </AlertDescription>
        <AlertAction>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              first.signedOut
                ? openEmailDialog({ kind: "password", account: first })
                : void actions?.look()
            }
          >
            {!first.signedOut ? (
              <T>Try again</T>
            ) : providerOf(first) === undefined ? (
              <T>Enter a new password</T>
            ) : (
              <T>Make a new code</T>
            )}
          </Button>
        </AlertAction>
      </Alert>
    );
  });
}

/** The draft in the address, from the moment it was started until it was sent or deleted. */
function useOpenDraft(onGone: () => void): ChittiMailDraft | null {
  const { compose: id } = useSearch({ from: "/_chat/email" });
  const { data, drafts } = useMailDrafts();
  const started = useEmailStore((state) => state.started);
  const listed = drafts.find((draft) => draft.id === id);
  const [seen, setSeen] = useState(listed);
  if (listed !== undefined && listed !== seen) setSeen(listed);
  const waiting = started !== null && started.id === id && seen?.id !== id;
  const gone = id !== undefined && data !== null && listed === undefined && !waiting;
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- The draft leaves on the server's word, when it was sent, and the address follows it.
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);
  return id === undefined ? null : (listed ?? (waiting ? started : null));
}

function Mailbox({ accounts }: { readonly accounts: ReadonlyArray<ChittiMailAccount> }) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const navigate = useNavigate();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const { view = "inbox", message: messageId } = useSearch({ from: "/_chat/email" });
  const actions = useEmailActions();
  const [chosenAccount, setAccount] = useState<ChittiMailAccountId | null>(null);
  const account = accounts.find(({ id }) => id === chosenAccount);
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), 200);
  const searching = query.trim() !== "" && search !== "";
  const { drafts } = useMailDrafts();
  const go = (next: EmailSearch, replace = false) =>
    void navigate({ to: "/email", search: next, replace });
  const urlView: EmailSearch["view"] = view === "inbox" ? undefined : view;
  const draft = useOpenDraft(() => go({ view: urlView, message: messageId }, true));
  const [openMessage, setOpenMessage] = useState<ChittiMailMessage | null>(null);
  const isOpen = draft !== null || messageId !== undefined;

  const unread = accounts
    .filter(({ id }) => account === undefined || id === account.id)
    .reduce((sum, { unread }) => sum + unread, 0);
  const counts: Partial<Record<EmailView, number>> = { inbox: unread, drafts: drafts.length };
  const back = (
    <div className="@3xl/email:hidden">
      <IconAction
        icon={ArrowLeftIcon}
        label={gt({ context: "button, returns to the list" })`Back`}
        onClick={() => go({ view: urlView, message: draft === null ? undefined : messageId })}
      />
    </div>
  );

  // Beside each other when there is room. Otherwise what is open has the page to itself.
  const aroundList = isOpen ? "hidden @3xl/email:flex" : "flex";

  return (
    <div className="@container/email flex min-h-0 flex-1 flex-col">
      <WorkspacePageContainer width="expanded" className="min-h-0 flex-1 gap-4 pb-5">
        <div
          className={cn(
            "min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-3",
            aroundList,
          )}
        >
          <h1 className="font-semibold text-2xl tracking-tight">
            <T>Email</T>
          </h1>
          <div className="flex gap-2">
            <Button
              size="icon"
              variant="ghost-muted"
              aria-label={gt`Look for new email`}
              onClick={() => void actions?.look()}
            >
              <RefreshIcon />
            </Button>
            <Button variant="outline" onClick={() => openEmailDialog({ kind: "accounts" })}>
              <UserRoundIcon />
              <T>Accounts</T>
            </Button>
            <Button
              variant={draft === null ? "accent" : "outline"}
              onClick={() =>
                void actions?.write({
                  about: null,
                  fields: account === undefined ? {} : { accountId: account.id },
                })
              }
            >
              <PenLineIcon />
              <T>New email</T>
            </Button>
          </div>
        </div>
        <AccountProblems accounts={accounts} />
        <div className={cn("min-w-0 flex-wrap items-center gap-2", aroundList)}>
          <div className="max-w-full overflow-x-auto">
            <ToggleGroup
              aria-label={gt`Mailbox`}
              value={searching ? [] : [view]}
              onValueChange={([next]) => {
                setQuery("");
                const picked = (next ?? view) as EmailView;
                go({ view: picked === "inbox" ? undefined : picked });
              }}
            >
              {EMAIL_VIEWS.map((option) => (
                <Toggle key={option} value={option}>
                  {m(VIEW_LABELS[option])}
                  {counts[option] ? (
                    <span className="text-muted-foreground tabular-nums">
                      {formatCount(counts[option], locale)}
                    </span>
                  ) : null}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
          {accounts.length < 2 ? null : (
            <Select
              value={account?.id ?? "all"}
              onValueChange={(next) =>
                setAccount(next === "all" ? null : (next as ChittiMailAccountId | null))
              }
            >
              <SelectTrigger size="compact" variant="ghost" aria-label={gt`Account`}>
                <SelectValue>{account?.email ?? gt`All accounts`}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="all">
                  <T>All accounts</T>
                </SelectItem>
                {accounts.map(({ id, email }) => (
                  <SelectItem key={id} value={id}>
                    {email}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          )}
          <InputGroup className="sm:ms-auto sm:max-w-56">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label={gt`Search all email`}
              placeholder={gt`Search all email`}
              maxLength={200}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </InputGroup>
        </div>
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 @3xl/email:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)]">
          <Pane label={gt`Emails`} hiddenWhenNarrow={isOpen}>
            {view === "drafts" && !searching ? (
              <Drafts drafts={drafts} accountId={account?.id} />
            ) : (
              <Messages
                // Another list starts at its top with its first page.
                key={`${view}:${account?.id}:${search}`}
                view={searching ? "all" : view === "drafts" ? "inbox" : view}
                accounts={accounts}
                accountId={account?.id}
                search={searching ? search : ""}
                openMessage={openMessage}
                onOpen={setOpenMessage}
              />
            )}
          </Pane>
          <Pane
            key={draft?.id ?? messageId ?? "none"}
            label={gt`Open email`}
            hiddenWhenNarrow={!isOpen}
          >
            {draft !== null && environmentId !== null ? (
              <DraftEditor
                environmentId={environmentId}
                draft={draft}
                accounts={accounts}
                back={back}
              />
            ) : messageId !== undefined ? (
              <MessageReader
                id={messageId}
                knownStar={openMessage?.id === messageId ? openMessage.starred : undefined}
                back={back}
                onLeave={() => go({ view: urlView })}
              />
            ) : (
              <div className="flex h-full items-center justify-center p-5">
                <p className="text-muted-foreground text-sm">
                  {view === "drafts" ? (
                    <T>Choose a draft to go on writing.</T>
                  ) : (
                    <T>Choose an email to read it.</T>
                  )}
                </p>
              </div>
            )}
          </Pane>
        </div>
      </WorkspacePageContainer>
    </div>
  );
}

function Pane({
  label,
  hiddenWhenNarrow,
  children,
}: {
  readonly label: string;
  readonly hiddenWhenNarrow: boolean;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "min-h-0 min-w-0 overflow-y-auto rounded-3xl bg-card shadow-sm/5",
        hiddenWhenNarrow && "hidden @3xl/email:block",
      )}
    >
      {children}
    </section>
  );
}

function Drafts({
  drafts,
  accountId,
}: {
  readonly drafts: ReadonlyArray<ChittiMailDraft>;
  readonly accountId: ChittiMailAccountId | undefined;
}) {
  const { compose: openId } = useSearch({ from: "/_chat/email" });
  const { data, error, refresh } = useMailDrafts();
  const shown = drafts.filter((draft) => accountId === undefined || draft.accountId === accountId);
  return (
    <EmailListBody
      loading={data === null}
      error={error}
      onRetry={refresh}
      empty={shown.length === 0 ? <T>No drafts.</T> : null}
    >
      {shown.map((draft) => (
        <DraftRow key={draft.id} draft={draft} selected={draft.id === openId} />
      ))}
    </EmailListBody>
  );
}

function Messages({
  view,
  accounts,
  accountId,
  search,
  openMessage,
  onOpen,
}: {
  readonly view: Exclude<EmailView, "drafts"> | "all";
  readonly accounts: ReadonlyArray<ChittiMailAccount>;
  readonly accountId: ChittiMailAccountId | undefined;
  readonly search: string;
  readonly openMessage: ChittiMailMessage | null;
  readonly onOpen: (message: ChittiMailMessage) => void;
}) {
  const { view: urlView, message: openId } = useSearch({ from: "/_chat/email" });
  const actions = useEmailActions();
  const [limit, setLimit] = useState(EMAIL_PAGE_LENGTH);
  const { data, error, refresh } = useMailMessages({
    view,
    search,
    limit,
    ...(accountId === undefined ? {} : { accountId }),
  });
  const messages = withOpenMessage(
    data?.messages ?? [],
    view === "unread" && openMessage?.id === openId ? openMessage : null,
  );
  const open = (message: ChittiMailMessage) => {
    onOpen(message);
    if (message.unread) void actions?.act(message.id, "read");
  };
  return (
    <>
      <EmailListBody
        loading={data === null}
        error={error}
        onRetry={refresh}
        empty={
          messages.length > 0 ? null : search !== "" ? (
            <T>No email matches.</T>
          ) : isFirstLook(accounts) ? (
            <T>Getting your newest email. This can take a minute.</T>
          ) : (
            <T>No email here.</T>
          )
        }
      >
        {messages.map((message) => (
          <MessageRow
            key={message.id}
            message={message}
            search={{ view: urlView }}
            selected={message.id === openId}
            onOpen={() => open(message)}
          />
        ))}
      </EmailListBody>
      {data === null ? null : (
        <ShowMore
          shown={data.messages.length}
          count={data.count}
          onMore={() => setLimit(Math.min(limit + EMAIL_PAGE_LENGTH, CHITTI_MAIL_PAGE_MAX_LENGTH))}
        />
      )}
    </>
  );
}
