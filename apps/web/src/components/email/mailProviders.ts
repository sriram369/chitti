import type { ChittiMailServer } from "@t3tools/contracts/chittiMail";

export interface MailProvider {
  readonly id: string;
  readonly name: string;
  readonly imap: ChittiMailServer;
  readonly smtp: ChittiMailServer;
  /** The provider's own page about making an app password. */
  readonly help: string;
}

const server = (
  host: string,
  port: number,
  security: ChittiMailServer["security"] = "tls",
): ChittiMailServer => ({ host, port, security });

/** Outlook is missing because Microsoft accepts no passwords from other apps any more. */
export const MAIL_PROVIDERS: ReadonlyArray<MailProvider> = [
  {
    id: "gmail",
    name: "Gmail",
    imap: server("imap.gmail.com", 993),
    smtp: server("smtp.gmail.com", 465),
    help: "https://support.google.com/accounts/answer/185833",
  },
  {
    id: "icloud",
    name: "iCloud",
    imap: server("imap.mail.me.com", 993),
    smtp: server("smtp.mail.me.com", 587, "starttls"),
    help: "https://support.apple.com/102654",
  },
  {
    id: "yahoo",
    name: "Yahoo",
    imap: server("imap.mail.yahoo.com", 993),
    smtp: server("smtp.mail.yahoo.com", 465),
    help: "https://help.yahoo.com/kb/SLN15241.html",
  },
  {
    id: "fastmail",
    name: "Fastmail",
    imap: server("imap.fastmail.com", 993),
    smtp: server("smtp.fastmail.com", 465),
    help: "https://www.fastmail.com/help/articles/360058752854/",
  },
];
