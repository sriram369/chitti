import type { ChittiMailMessageId } from "@t3tools/contracts/baseSchemas";
import type {
  ChittiMailFile,
  ChittiMailOpened,
  ChittiMailPerson,
} from "@t3tools/contracts/chittiMail";
import { T, useGT, useLocale } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  DownloadIcon,
  EllipsisIcon,
  ForwardIcon,
  type LucideIcon,
  ReplyAllIcon,
  ReplyIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { formatBytes } from "~/lib/formatBytes";
import { observeResize } from "~/lib/observeResize";
import { useMailOpened } from "~/state/chittiMail";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { linkedText, mailtoFields, messageDocument } from "./email.logic";
import { useEmailActions } from "./useEmailActions";

export function IconAction({
  icon: Icon,
  label,
  onClick,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    <SharedTooltipTrigger
      render={<Button size="icon-sm" variant="ghost-muted" aria-label={label} onClick={onClick} />}
      label={label}
    >
      <Icon />
    </SharedTooltipTrigger>
  );
}

/** An email's own page, sealed off from the app and from the web. */
function MessagePage({
  html,
  webPictures,
  title,
  onWriteTo,
}: {
  readonly html: string;
  readonly webPictures: boolean;
  readonly title: string;
  readonly onWriteTo: (fields: { readonly to: string; readonly subject: string }) => void;
}) {
  const [height, setHeight] = useState(120);
  const stop = useRef<(() => void) | null>(null);
  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- The page inside is watched from its load until it leaves the screen.
  useEffect(() => () => stop.current?.(), []);
  return (
    <iframe
      title={title}
      // It has the app's origin so its height can be read, and no scripts that could use that.
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={messageDocument(html, webPictures)}
      height={height}
      // On a dark page the email keeps its own white paper, with some room around it.
      className="block w-full border-0 bg-white dark:box-content dark:w-[calc(100%-2rem)] dark:rounded-2xl dark:p-4"
      onLoad={(event) => {
        stop.current?.();
        const page = event.currentTarget.contentDocument;
        if (page === null) return;
        const measure = () => {
          const { scrollWidth, clientWidth } = page.documentElement;
          const scrollbar = scrollWidth > clientWidth ? 16 : 0;
          setHeight(Math.ceil(page.body.getBoundingClientRect().height) + scrollbar);
        };
        const unobserve = observeResize(page.body, measure);
        const click = (click: MouseEvent) => {
          const link = (click.target as Element | null)?.closest?.("a[href]");
          const fields = mailtoFields(link?.getAttribute("href") ?? "");
          if (fields === null) return;
          click.preventDefault();
          onWriteTo(fields);
        };
        page.addEventListener("click", click);
        stop.current = () => {
          unobserve();
          page.removeEventListener("click", click);
        };
        measure();
      }}
    />
  );
}

function PlainText({ text }: { readonly text: string }) {
  return (
    <p className="select-text whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere" dir="auto">
      {linkedText(text).map((part) =>
        part.url === null ? (
          part.text
        ) : (
          <a
            key={part.at}
            href={part.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {part.text}
          </a>
        ),
      )}
    </p>
  );
}

function People({ people }: { readonly people: ReadonlyArray<ChittiMailPerson> }) {
  const locale = useLocale();
  return (
    <span className="select-text wrap-anywhere" dir="auto">
      {new Intl.ListFormat(locale, { type: "unit" }).format(
        people.map(({ name, address }) => (name === "" ? address : `${name} <${address}>`)),
      )}
    </span>
  );
}

function FileButton({
  file,
  onDownload,
}: {
  readonly file: ChittiMailFile;
  readonly onDownload: () => Promise<void> | undefined;
}) {
  const [loading, setLoading] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      className="max-w-full"
      disabled={loading}
      onClick={() => {
        setLoading(true);
        void Promise.resolve(onDownload()).finally(() => setLoading(false));
      }}
    >
      {loading ? <Spinner /> : <DownloadIcon />}
      <span className="min-w-0 truncate" dir="auto">
        {file.name}
      </span>
      <span className="text-muted-foreground tabular-nums">{formatBytes(file.size)}</span>
    </Button>
  );
}

/** Give it the message's id as its key. */
export function MessageReader({
  id,
  knownStar,
  back,
  onLeave,
}: {
  readonly id: ChittiMailMessageId;
  /** Whether the list showed a star. It is newer than what was read some minutes ago. */
  readonly knownStar: boolean | undefined;
  readonly back: ReactNode;
  readonly onLeave: () => void;
}) {
  const gt = useGT();
  const { data, error, refresh } = useMailOpened(id);
  if (data !== null) {
    return <Message message={data} knownStar={knownStar} back={back} onLeave={onLeave} />;
  }
  return (
    <div className="flex flex-col gap-4 p-5">
      {back}
      {error === null ? (
        <div role="status" aria-label={gt`Loading`} className="flex flex-col gap-4">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <Alert variant="error">
          <AlertDescription>
            {error}
            <Button size="sm" variant="outline" className="self-start" onClick={refresh}>
              <T>Try again</T>
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function Message({
  message,
  knownStar,
  back,
  onLeave,
}: {
  readonly message: ChittiMailOpened;
  readonly knownStar: boolean | undefined;
  readonly back: ReactNode;
  readonly onLeave: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const actions = useEmailActions();
  const [pictures, setPictures] = useState(false);
  const [chosenStar, setChosenStar] = useState<boolean | null>(null);
  const starred = chosenStar ?? knownStar ?? message.starred;
  const { id } = message;
  const answer = (kind: "reply" | "replyAll" | "forward") =>
    void actions?.write({ about: { kind, messageId: id }, fields: {} });
  const leaveAfter = (action: "archive" | "restore" | "delete" | "unread") => {
    onLeave();
    void actions?.act(id, action);
  };
  const star = async () => {
    setChosenStar(!starred);
    const done = await actions?.act(id, starred ? "unstar" : "star");
    if (done !== true) setChosenStar(starred);
  };
  return (
    <article className="flex min-w-0 flex-col gap-4 p-5">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {back}
        <Button size="sm" variant="outline" onClick={() => answer("reply")}>
          <ReplyIcon />
          <T context="button, answers an email">Reply</T>
        </Button>
        {message.to.length + message.cc.length > 1 ? (
          <IconAction
            icon={ReplyAllIcon}
            label={gt`Reply to all`}
            onClick={() => answer("replyAll")}
          />
        ) : null}
        <IconAction
          icon={ForwardIcon}
          label={gt({ context: "button, passes an email on" })`Forward`}
          onClick={() => answer("forward")}
        />
        <div className="ms-auto flex items-center gap-1">
          <SharedTooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt({ context: "button, marks an email with a star" })`Star`}
                aria-pressed={starred}
                onClick={() => void star()}
              />
            }
            label={
              starred
                ? gt`Remove the star`
                : gt({ context: "button, marks an email with a star" })`Star`
            }
          >
            <StarIcon className={starred ? "fill-warning text-warning" : undefined} />
          </SharedTooltipTrigger>
          {message.folder === "archive" ? (
            <IconAction
              icon={ArchiveRestoreIcon}
              label={gt`Move to inbox`}
              onClick={() => leaveAfter("restore")}
            />
          ) : message.folder === "inbox" ? (
            <IconAction
              icon={ArchiveIcon}
              label={gt({ context: "button, puts an email away" })`Archive`}
              onClick={() => leaveAfter("archive")}
            />
          ) : null}
          <IconAction icon={Trash2Icon} label={gt`Delete`} onClick={() => leaveAfter("delete")} />
          <Menu>
            <MenuTrigger
              render={<Button size="icon-sm" variant="ghost-muted" aria-label={gt`More actions`} />}
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => leaveAfter("unread")}>
                <T>Mark as unread</T>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
      <h2 className="select-text font-semibold text-lg leading-snug wrap-anywhere" dir="auto">
        {message.subject || <T>No subject</T>}
      </h2>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
        <dt className="text-muted-foreground">
          <T context="who sent an email">From</T>
        </dt>
        <dd>
          <People people={[message.from]} />
        </dd>
        {message.to.length === 0 ? null : (
          <>
            <dt className="text-muted-foreground">
              <T context="who an email went to">To</T>
            </dt>
            <dd>
              <People people={message.to} />
            </dd>
          </>
        )}
        {message.cc.length === 0 ? null : (
          <>
            <dt className="text-muted-foreground">
              <T context="who got a copy of an email">Cc</T>
            </dt>
            <dd>
              <People people={message.cc} />
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">
          <T>Date</T>
        </dt>
        <dd>
          {new Date(message.date).toLocaleString(locale, { dateStyle: "full", timeStyle: "short" })}
        </dd>
      </dl>
      {message.webPictures && !pictures ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-background p-3 text-muted-foreground text-xs">
          <p className="min-w-0 flex-1 basis-60">
            <T>
              Pictures from the web are hidden, because loading them tells the sender that you
              opened this.
            </T>
          </p>
          <Button size="sm" variant="outline" onClick={() => setPictures(true)}>
            <T>Show pictures</T>
          </Button>
        </div>
      ) : null}
      {message.html === null ? (
        <PlainText text={message.text} />
      ) : (
        <MessagePage
          html={message.html}
          webPictures={pictures}
          title={gt`The email`}
          onWriteTo={(fields) => void actions?.write({ about: null, fields })}
        />
      )}
      {message.files.length === 0 ? null : (
        <section aria-label={gt`Files`} className="flex flex-wrap gap-2">
          {message.files.map((file) => (
            <FileButton
              key={file.index}
              file={file}
              onDownload={() => actions?.download(id, file)}
            />
          ))}
        </section>
      )}
    </article>
  );
}
