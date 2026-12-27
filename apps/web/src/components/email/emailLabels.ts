import { type Msg, msg } from "gt-react";

import type { EmailView } from "./emailSearch";

export const VIEW_LABELS: Record<EmailView, string | Msg> = {
  inbox: msg("Inbox"),
  unread: msg({ context: "emails that were not read yet" })`Unread`,
  starred: msg({ context: "emails marked with a star" })`Starred`,
  drafts: msg("Drafts"),
  sent: msg({ context: "emails that were sent" })`Sent`,
  archive: msg({ context: "a place for emails, not an action" })`Archive`,
};
