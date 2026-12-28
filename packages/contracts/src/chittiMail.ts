import * as Schema from "effect/Schema";

import {
  ChittiAgentId,
  ChittiMailAccountId,
  ChittiMailDraftId,
  ChittiMailFileId,
  ChittiMailMessageId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

export const CHITTI_MAIL_PAGE_MAX_LENGTH = 1_000;
/** The files of one email together. Most mail servers refuse more. */
export const CHITTI_MAIL_FILES_MAX_BYTES = 18 * 1024 * 1024;
/** A file travels in parts of this size, because one request cannot hold a large one. */
export const CHITTI_MAIL_FILE_PART_BYTES = 2 * 1024 * 1024;

// `chitti-core` answers a value that is too long in words, so these only stop abuse.
const Text = Schema.String.check(Schema.isMaxLength(20_000));
const LongText = Schema.String.check(Schema.isMaxLength(1_000_000));
const FilePart = Schema.String.check(Schema.isMaxLength(CHITTI_MAIL_FILE_PART_BYTES * 2));
const Password = Schema.RedactedFromValue(Schema.String.check(Schema.isMaxLength(2_000)));

export const ChittiMailSecurity = Schema.Literals(["tls", "starttls", "none"]);
export type ChittiMailSecurity = typeof ChittiMailSecurity.Type;

export const ChittiMailServer = Schema.Struct({
  host: Text,
  port: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65_535 })),
  /** `none` is refused for every server that is not on the same computer. */
  security: ChittiMailSecurity,
});
export type ChittiMailServer = typeof ChittiMailServer.Type;

export const ChittiMailAccount = Schema.Struct({
  id: ChittiMailAccountId,
  email: Schema.String,
  /** The name other people see. */
  name: Schema.String,
  username: Schema.String,
  imap: ChittiMailServer,
  smtp: ChittiMailServer,
  /** Agents may search and read this account, and write drafts in it. They can never send. */
  agentsMayRead: Schema.Boolean,
  /** Why the newest look at the server failed, in words, or empty. */
  problem: Schema.String,
  /** The server refused the password, so Chitti stopped trying. */
  signedOut: Schema.Boolean,
  syncedAt: Schema.NullOr(Schema.Int),
  unread: Schema.Int,
});
export type ChittiMailAccount = typeof ChittiMailAccount.Type;

export const ChittiMailAccountListInput = Schema.Struct({});
export const ChittiMailAccountListResult = Schema.Struct({
  accounts: Schema.Array(ChittiMailAccount),
});
export type ChittiMailAccountListResult = typeof ChittiMailAccountListResult.Type;

/** Who runs the mail of an address. `microsoft` is known only to say that it does not work yet. */
export const ChittiMailHost = Schema.Literals([
  "google",
  "icloud",
  "yahoo",
  "fastmail",
  "microsoft",
]);
export type ChittiMailHost = typeof ChittiMailHost.Type;

export const ChittiMailFindHostInput = Schema.Struct({ email: Text });
export type ChittiMailFindHostInput = typeof ChittiMailFindHostInput.Type;
export const ChittiMailFindHostResult = Schema.Struct({
  /** Null when it is someone else, or when nobody could be asked. */
  host: Schema.NullOr(ChittiMailHost),
});
export type ChittiMailFindHostResult = typeof ChittiMailFindHostResult.Type;

export const ChittiMailConnectInput = Schema.Struct({
  email: Text,
  name: Text,
  /** Empty when it is the email address. */
  username: Text,
  password: Password,
  imap: ChittiMailServer,
  smtp: ChittiMailServer,
  agentsMayRead: Schema.Boolean,
});
export type ChittiMailConnectInput = typeof ChittiMailConnectInput.Type;

export const ChittiMailAccountTarget = Schema.Struct({ id: ChittiMailAccountId });
export type ChittiMailAccountTarget = typeof ChittiMailAccountTarget.Type;

export const ChittiMailAccountUpdateInput = Schema.Struct({
  id: ChittiMailAccountId,
  name: Schema.optional(Text),
  password: Schema.optional(Password),
  agentsMayRead: Schema.optional(Schema.Boolean),
});
export type ChittiMailAccountUpdateInput = typeof ChittiMailAccountUpdateInput.Type;

export const ChittiMailPerson = Schema.Struct({ name: Schema.String, address: Schema.String });
export type ChittiMailPerson = typeof ChittiMailPerson.Type;

export const ChittiMailView = Schema.Literals([
  "inbox",
  "unread",
  "starred",
  "sent",
  "archive",
  "all",
]);
export type ChittiMailView = typeof ChittiMailView.Type;

export const ChittiMailQuery = Schema.Struct({
  view: ChittiMailView,
  accountId: Schema.optional(ChittiMailAccountId),
  search: Schema.String.check(Schema.isMaxLength(200)),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: CHITTI_MAIL_PAGE_MAX_LENGTH })),
});
export type ChittiMailQuery = typeof ChittiMailQuery.Type;

export const ChittiMailMessage = Schema.Struct({
  id: ChittiMailMessageId,
  accountId: ChittiMailAccountId,
  folder: Schema.Literals(["inbox", "sent", "archive", "trash"]),
  from: ChittiMailPerson,
  recipients: Schema.Array(ChittiMailPerson),
  subject: Schema.String,
  date: Schema.Int,
  snippet: Schema.String,
  unread: Schema.Boolean,
  starred: Schema.Boolean,
  hasFiles: Schema.Boolean,
});
export type ChittiMailMessage = typeof ChittiMailMessage.Type;

export const ChittiMailPage = Schema.Struct({
  messages: Schema.Array(ChittiMailMessage),
  /** How many match, whether shown or not. */
  count: Schema.Int,
});
export type ChittiMailPage = typeof ChittiMailPage.Type;

export const ChittiMailMessageTarget = Schema.Struct({ id: ChittiMailMessageId });
export type ChittiMailMessageTarget = typeof ChittiMailMessageTarget.Type;

export const ChittiMailFile = Schema.Struct({
  /** Where it is in the message. */
  index: Schema.Int,
  name: Schema.String,
  mime: Schema.String,
  size: Schema.Int,
});
export type ChittiMailFile = typeof ChittiMailFile.Type;

export const ChittiMailOpened = Schema.Struct({
  ...ChittiMailMessage.fields,
  files: Schema.Array(ChittiMailFile),
  to: Schema.Array(ChittiMailPerson),
  cc: Schema.Array(ChittiMailPerson),
  /** Where answers go when it is not the sender. */
  replyTo: Schema.Array(ChittiMailPerson),
  text: Schema.String,
  /** Already cleaned. Null when the sender wrote plain text only. */
  html: Schema.NullOr(Schema.String),
  /** It has pictures on the web. Loading one tells the sender that the message was opened. */
  webPictures: Schema.Boolean,
});
export type ChittiMailOpened = typeof ChittiMailOpened.Type;

export const ChittiMailAction = Schema.Literals([
  "read",
  "unread",
  "star",
  "unstar",
  "archive",
  "restore",
  "delete",
]);
export type ChittiMailAction = typeof ChittiMailAction.Type;

export const ChittiMailActInput = Schema.Struct({
  id: ChittiMailMessageId,
  action: ChittiMailAction,
});
export type ChittiMailActInput = typeof ChittiMailActInput.Type;

export const ChittiMailReadFileInput = Schema.Struct({
  id: ChittiMailMessageId,
  index: Schema.Int,
  offset: Schema.Int,
});
export type ChittiMailReadFileInput = typeof ChittiMailReadFileInput.Type;

export const ChittiMailFilePart = Schema.Struct({
  name: Schema.String,
  mime: Schema.String,
  /** Of the whole file. */
  size: Schema.Int,
  /** This part, in base64. */
  data: Schema.String,
});
export type ChittiMailFilePart = typeof ChittiMailFilePart.Type;

/** A field that is left out keeps its value. The three lines hold names and addresses. */
export const ChittiMailDraftFields = Schema.Struct({
  accountId: Schema.optional(ChittiMailAccountId),
  to: Schema.optional(Text),
  cc: Schema.optional(Text),
  bcc: Schema.optional(Text),
  subject: Schema.optional(Text),
  body: Schema.optional(LongText),
});
export type ChittiMailDraftFields = typeof ChittiMailDraftFields.Type;

export const ChittiMailDraftStatus = Schema.Literals(["open", "sending", "failed", "unsure"]);
export type ChittiMailDraftStatus = typeof ChittiMailDraftStatus.Type;

export const ChittiMailDraft = Schema.Struct({
  id: ChittiMailDraftId,
  accountId: ChittiMailAccountId,
  to: Schema.String,
  cc: Schema.String,
  bcc: Schema.String,
  subject: Schema.String,
  body: Schema.String,
  /** `unsure` when the connection broke while it was being sent. It may have gone out. */
  status: ChittiMailDraftStatus,
  problem: Schema.String,
  byAgent: Schema.Boolean,
  /** Null when the person wrote it, or a chat that is no agent's. */
  agentId: Schema.NullOr(ChittiAgentId),
  reason: Schema.String,
  files: Schema.Array(
    Schema.Struct({
      id: ChittiMailFileId,
      name: Schema.String,
      mime: Schema.String,
      size: Schema.Int,
    }),
  ),
  createdAt: Schema.Int,
  updatedAt: Schema.Int,
});
export type ChittiMailDraft = typeof ChittiMailDraft.Type;

export const ChittiMailDraftListInput = Schema.Struct({});
/** Newest change first. */
export const ChittiMailDraftListResult = Schema.Struct({ drafts: Schema.Array(ChittiMailDraft) });
export type ChittiMailDraftListResult = typeof ChittiMailDraftListResult.Type;

export const ChittiMailDraftKind = Schema.Literals(["reply", "replyAll", "forward"]);
export type ChittiMailDraftKind = typeof ChittiMailDraftKind.Type;

export const ChittiMailDraftCreateInput = Schema.Struct({
  /** The message it answers or passes on. */
  about: Schema.NullOr(
    Schema.Struct({ kind: ChittiMailDraftKind, messageId: ChittiMailMessageId }),
  ),
  fields: ChittiMailDraftFields,
});
export type ChittiMailDraftCreateInput = typeof ChittiMailDraftCreateInput.Type;

export const ChittiMailDraftSaveInput = Schema.Struct({
  id: ChittiMailDraftId,
  fields: ChittiMailDraftFields,
});
export type ChittiMailDraftSaveInput = typeof ChittiMailDraftSaveInput.Type;

export const ChittiMailDraftTarget = Schema.Struct({ id: ChittiMailDraftId });
export type ChittiMailDraftTarget = typeof ChittiMailDraftTarget.Type;

export const ChittiMailAttachInput = Schema.Struct({
  id: ChittiMailDraftId,
  /** Null for the first part. Its answer has the id for the others. */
  fileId: Schema.NullOr(ChittiMailFileId),
  name: Text,
  mime: Text,
  /** This part, in base64. */
  data: FilePart,
  last: Schema.Boolean,
});
export type ChittiMailAttachInput = typeof ChittiMailAttachInput.Type;
export const ChittiMailAttachResult = Schema.Struct({ fileId: ChittiMailFileId });
export type ChittiMailAttachResult = typeof ChittiMailAttachResult.Type;

export const ChittiMailDetachInput = Schema.Struct({
  id: ChittiMailDraftId,
  fileId: ChittiMailFileId,
});
export type ChittiMailDetachInput = typeof ChittiMailDetachInput.Type;

export const ChittiMailNoticeInput = Schema.Struct({});
/** Something the person should hear about right now. */
export const ChittiMailNotice = Schema.Struct({ message: Schema.String });
export type ChittiMailNotice = typeof ChittiMailNotice.Type;

export class ChittiMailError extends Schema.TaggedError<ChittiMailError>()("ChittiMailError", {
  /** `refused`: the server did not accept the password. `unreachable`: it did not answer. */
  reason: Schema.Literals([
    "invalid",
    "not_found",
    "conflict",
    "refused",
    "unreachable",
    "internal",
  ]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

/** What an agent's tool takes to say why it wrote something. */
export const ChittiMailDraftReason = TrimmedNonEmptyString.check(Schema.isMaxLength(1_000));
