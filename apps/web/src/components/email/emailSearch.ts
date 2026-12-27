import type { ChittiMailDraftId, ChittiMailMessageId } from "@t3tools/contracts/baseSchemas";

export const EMAIL_VIEWS = ["inbox", "unread", "starred", "drafts", "sent", "archive"] as const;
export type EmailView = (typeof EMAIL_VIEWS)[number];

export interface EmailSearch {
  readonly view?: Exclude<EmailView, "inbox"> | undefined;
  readonly message?: ChittiMailMessageId | undefined;
  /** The draft being written, in front of the message it may be about. */
  readonly compose?: ChittiMailDraftId | undefined;
}

// The router reads a bare `compose=42` as a number.
const idFromUrl = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value) : undefined;

export const emailSearchFromUrl = (raw: Record<string, unknown>): EmailSearch => ({
  view:
    raw.view === "inbox"
      ? undefined
      : (EMAIL_VIEWS.find((view) => view === raw.view) as EmailSearch["view"]),
  message: idFromUrl(raw.message) as ChittiMailMessageId | undefined,
  compose: idFromUrl(raw.compose) as ChittiMailDraftId | undefined,
});
