import type { ChittiMailHost, ChittiMailServer } from "@t3tools/contracts/chittiMail";
import { msg, type Msg } from "gt-react";

/** A place on the provider's own site, in the words the person sees there. All texts are `msg`. */
interface CodePage {
  readonly url: string;
  readonly title: string;
  readonly field: string;
  readonly button: string | Msg;
  /** What to do there until the name can be typed. The rest is the same everywhere. */
  readonly find: string | null;
}

/** Why the page may offer no code, and where to change that. */
interface CodeHelp {
  readonly reasons: ReadonlyArray<string>;
  readonly fix?: { readonly label: string; readonly url: string };
}

export interface MailProvider {
  readonly id: Exclude<ChittiMailHost, "microsoft">;
  readonly name: string;
  /** Who the person has the account with. */
  readonly company: string;
  readonly imap: ChittiMailServer;
  readonly smtp: ChittiMailServer;
  /** What the account needs before the provider makes a code. */
  readonly needs: string | null;
  readonly page: CodePage;
  readonly help: CodeHelp;
  readonly letters: "letters" | "lettersAndNumbers";
  /** The provider cancels every code when the person changes their password. */
  readonly endsWithPassword: boolean;
}

const server = (
  host: string,
  port: number,
  security: ChittiMailServer["security"] = "tls",
): ChittiMailServer => ({ host, port, security });

/** Outlook is missing because Microsoft accepts no passwords from other apps any more. */
export const MAIL_PROVIDERS: ReadonlyArray<MailProvider> = [
  {
    id: "google",
    name: "Gmail",
    company: "Google",
    imap: server("imap.gmail.com", 993),
    smtp: server("smtp.gmail.com", 465),
    needs: msg("Google only gives codes to accounts with 2-Step Verification turned on."),
    page: {
      url: "https://myaccount.google.com/apppasswords",
      title: msg("App passwords"),
      field: msg("App name"),
      button: msg({ context: "button that makes a new app password" })`Create`,
      find: null,
    },
    help: {
      reasons: [
        msg("2-Step Verification is off. Turn it on, then open the page again."),
        msg(
          "It's a work or school account, it has Advanced Protection, or it only uses security keys. Google may not give codes to these, and then Chitti can't connect that inbox yet.",
        ),
      ],
      fix: {
        label: msg("Turn on 2-Step Verification"),
        url: "https://myaccount.google.com/signinoptions/twosv",
      },
    },
    letters: "letters",
    endsWithPassword: true,
  },
  {
    id: "icloud",
    name: "iCloud",
    company: "Apple",
    imap: server("imap.mail.me.com", 993),
    smtp: server("smtp.mail.me.com", 587, "starttls"),
    needs: msg("Apple only gives codes to accounts with two-factor authentication turned on."),
    page: {
      url: "https://account.apple.com/account/manage/section/security",
      title: msg("App-Specific Passwords"),
      field: msg("Name of the app"),
      button: msg({ context: "button that makes a new app password" })`Create`,
      find: msg("Choose App-Specific Passwords, then generate a new one"),
    },
    help: {
      reasons: [
        msg(
          "Two-factor authentication is off. Turn it on in Settings on your iPhone or Mac, under your name, then open the page again.",
        ),
        msg("The address has no iCloud Mail yet. Turn that on in iCloud settings first."),
      ],
    },
    letters: "letters",
    endsWithPassword: true,
  },
  {
    id: "yahoo",
    name: "Yahoo",
    company: "Yahoo",
    imap: server("imap.mail.yahoo.com", 993),
    smtp: server("smtp.mail.yahoo.com", 465),
    needs: null,
    page: {
      url: "https://login.yahoo.com/account/security",
      title: msg("App passwords"),
      field: msg("App name"),
      button: msg("Generate password"),
      find: msg("Under External connections, press Create app password"),
    },
    help: {
      reasons: [
        msg(
          "Yahoo doesn't give codes to every account. It helps to use the browser where you normally sign in to Yahoo, and not a private window.",
        ),
      ],
    },
    letters: "letters",
    endsWithPassword: false,
  },
  {
    id: "fastmail",
    name: "Fastmail",
    company: "Fastmail",
    imap: server("imap.fastmail.com", 993),
    smtp: server("smtp.fastmail.com", 465),
    needs: null,
    page: {
      url: "https://app.fastmail.com/settings/security",
      title: msg("New app password"),
      field: msg("Name"),
      button: msg("Generate password"),
      find: msg("Find app passwords, press New app password, and choose Custom as the name"),
    },
    help: {
      reasons: [
        msg("Fastmail may ask for your normal password first, to check that it's you."),
        msg("Someone else manages the account. Ask them whether app passwords are allowed."),
      ],
    },
    letters: "lettersAndNumbers",
    endsWithPassword: false,
  },
];

export const providerOf = ({ imap }: { readonly imap: ChittiMailServer }) =>
  MAIL_PROVIDERS.find((provider) => provider.imap.host === imap.host);

const CODE_LENGTH = 16;

/**
 * Reads what was typed or pasted as a code. Providers show it in groups, with spaces or dashes that
 * mean nothing. `other` is most likely the person's normal password, which must not be sent.
 */
export function readCode(
  { letters }: Pick<MailProvider, "letters">,
  text: string,
): { readonly kind: "code"; readonly code: string } | { readonly kind: "part" | "other" } {
  const code = text.replace(/[\s-]/g, "");
  const allowed = letters === "letters" ? /^[a-z]*$/i : /^[a-z0-9]*$/i;
  if (!allowed.test(code) || code.length > CODE_LENGTH) return { kind: "other" };
  return code.length === CODE_LENGTH ? { kind: "code", code } : { kind: "part" };
}
