import type {
  ChittiMailDraft,
  ChittiMailMessage,
  ChittiMailPerson,
} from "@t3tools/contracts/chittiMail";

export const personName = ({ name, address }: ChittiMailPerson) => name || address;

/** Who a line in a list is about: the sender, or for sent mail the people it went to. */
export const otherSide = (message: ChittiMailMessage): ReadonlyArray<ChittiMailPerson> =>
  message.folder === "sent" ? message.recipients : [message.from];

/** Nothing was written in it yet, so a new email can go in it instead of beside it. */
export const isBlankDraft = (draft: ChittiMailDraft) =>
  draft.status === "open" &&
  !draft.byAgent &&
  draft.files.length === 0 &&
  [draft.to, draft.cc, draft.bcc, draft.subject, draft.body].every((field) => field === "");

/** The list with the message that is being read, which stops being unread while it is open. */
export function withOpenMessage(
  messages: ReadonlyArray<ChittiMailMessage>,
  open: ChittiMailMessage | null,
): ReadonlyArray<ChittiMailMessage> {
  if (open === null || messages.some(({ id }) => id === open.id)) return messages;
  const index = messages.findIndex(({ date }) => date < open.date);
  return messages.toSpliced(index === -1 ? messages.length : index, 0, { ...open, unread: false });
}

export type TextPart = {
  /** Where it starts in the text. */
  readonly at: number;
  readonly text: string;
  readonly url: string | null;
};

/** Plain text with its web addresses apart, so they can be links. */
export function linkedText(text: string): ReadonlyArray<TextPart> {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    // The end of a sentence is not part of the address.
    const url = match[0].replace(/[).,;:!?'\]]+$/, "");
    if (match.index > end) parts.push({ at: end, text: text.slice(end, match.index), url: null });
    parts.push({ at: match.index, text: url, url });
    end = match.index + url.length;
  }
  if (end < text.length) parts.push({ at: end, text: text.slice(end), url: null });
  return parts;
}

/** Who a `mailto:` link writes to. Whatever else it asks for is the sender's wish, not ours. */
export function mailtoFields(
  href: string,
): { readonly to: string; readonly subject: string } | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "mailto:") return null;
    return {
      to: decodeURIComponent(url.pathname),
      subject: url.searchParams.get("subject") ?? "",
    };
  } catch {
    return null;
  }
}

const MESSAGE_STYLE = `
html { overflow: auto hidden; }
body { display: flow-root; margin: 0; background: #fff; color: #171717;
  font: 14px/1.5 system-ui, sans-serif; overflow-wrap: break-word; }
img { max-width: 100%; height: auto; }
table { max-width: 100%; }
a { color: #0b57d0; }
blockquote { margin: 0 0 0 8px; padding-left: 12px; border-left: 2px solid #ddd; }
pre { white-space: pre-wrap; }
`;

/**
 * The page an email is shown in. `chitti-core` already cleaned the HTML. This also stops scripts,
 * forms and everything from the web, so the sender cannot see that the email was opened.
 */
export const messageDocument = (html: string, webPictures: boolean) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${webPictures ? " https: http:" : ""}"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light"><style>${MESSAGE_STYLE}</style></head><body>${html}</body></html>`;

/** Saves what is typed after a short pause, one save after the other. */
export class DraftSaver<Fields extends object> {
  readonly #save: (fields: Partial<Fields>) => Promise<boolean>;
  readonly #pause: number;
  #waiting: Partial<Fields> = {};
  #timer: ReturnType<typeof setTimeout> | undefined;
  #last: Promise<boolean> = Promise.resolve(true);

  constructor(save: (fields: Partial<Fields>) => Promise<boolean>, pause = 600) {
    this.#save = save;
    this.#pause = pause;
  }

  change(fields: Partial<Fields>) {
    this.#waiting = { ...this.#waiting, ...fields };
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), this.#pause);
  }

  /** Saves what waits right now. Says whether everything is safe. */
  flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    this.#last = this.#last.then(async () => {
      const fields = this.#waiting;
      if (Object.keys(fields).length === 0) return true;
      this.#waiting = {};
      const saved = await this.#save(fields);
      // It goes along with the next save. What was typed since then is newer.
      if (!saved) this.#waiting = { ...fields, ...this.#waiting };
      return saved;
    });
    return this.#last;
  }
}
