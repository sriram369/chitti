/**
 * What an agent wants to do in Gmail, in the words a person would use: who gets the email and all
 * of what it says. Gmail's own request can hold only the id of a draft or of the email it answers.
 */
import { appChangeRows, appWords } from "@t3tools/shared/appChangeRows";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { plainText } from "../../chitti/plainText.ts";
import { field } from "../unknownField.ts";

type Input = Readonly<Record<string, unknown>>;
type Line = readonly [label: string, value: string];

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const Person = Schema.Union([
  Schema.String,
  Schema.Struct({ email: Schema.String, name: Schema.optionalKey(Schema.String) }),
]);
const People = Schema.Union([Person, Schema.Array(Person)]);
/** The parts of Gmail's message or draft that a request shows. */
const GmailMessage = Schema.Struct({
  subject: Schema.optionalKey(Schema.String),
  sender: Schema.optionalKey(People),
  toRecipients: Schema.optionalKey(People),
  ccRecipients: Schema.optionalKey(People),
  bccRecipients: Schema.optionalKey(People),
  plaintextBody: Schema.optionalKey(Schema.String),
  attachments: Schema.optionalKey(
    Schema.Array(Schema.Struct({ filename: Schema.optionalKey(Schema.String) })),
  ),
});
type GmailMessage = typeof GmailMessage.Type;
const decodeMessage = Schema.decodeUnknownOption(GmailMessage);
const decodeThread = Schema.decodeUnknownOption(
  Schema.Struct({ messages: Schema.NonEmptyArray(Schema.Unknown) }),
);

/** The newest message of a conversation, or the message or draft itself. */
export const readGmail = (answer: unknown): GmailMessage | undefined =>
  Option.getOrUndefined(
    decodeMessage(
      Option.match(decodeThread(answer), {
        onNone: () => answer,
        onSome: ({ messages }) => messages.at(-1),
      }),
    ),
  );

/** The one id each tool acts on. Another id in the same request must not decide what is shown. */
const ACTS_ON: Readonly<Record<string, ReadonlyArray<string>>> = {
  send_message: ["draftId", "replyToMessageId", "replyThreadId"],
  reply: ["messageId"],
  forward: ["messageId"],
  create_draft: ["replyToMessageId"],
  update_draft: ["draftId"],
};
const ANY_ID = ["draftId", "messageId", "threadId"];

/** What to ask Gmail for, so the request can say what an id stands for. */
export function gmailLookUp(
  tool: string,
  input: Input,
): readonly [tool: string, input: Input] | undefined {
  const name = (ACTS_ON[tool] ?? ANY_ID).find((one) => text(input[one]) !== "");
  if (name === undefined) return undefined;
  const id = text(input[name]);
  if (name === "draftId") return ["get_draft", { draftId: id }];
  if (name === "messageId" || name === "replyToMessageId")
    return ["get_message", { messageId: id }];
  return ["get_thread", { threadId: id, messageFormat: "MINIMAL" }];
}

const people = (value: unknown): string =>
  (Array.isArray(value) ? value : [value])
    .map((one: unknown) => {
      const [email, name] = [text(field(one, "email")), text(field(one, "name"))];
      return typeof one === "string" ? one.trim() : name === "" ? email : `${name} <${email}>`;
    })
    .filter((one) => one !== "")
    .join(", ");

/** A line only where there is something to say. */
const line = (label: string, value: string): ReadonlyArray<Line> =>
  value === "" ? [] : [[label, value]];

/** Where a link really goes, because its words can say something else. */
const withAddresses = (html: string) =>
  html.replaceAll(
    /<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (_, quoted?: string, single?: string, bare?: string, words?: string) => {
      const address = quoted ?? single ?? bare ?? "";
      const said = (words ?? "").trim();
      return said === address ? said : `${said} (${address})`;
    },
  );

const squeezed = (value: string) => value.replaceAll(/\s+/g, " ").trim();

function messageLines(input: Input, plainField = "body"): ReadonlyArray<Line> {
  const plain = text(input[plainField]);
  const html = text(input["htmlBody"]);
  if (html === "") return line("Message", plain);
  const rich = plainText(withAddresses(html));
  return [
    ...line("Message", rich),
    // People whose mail program shows no formatting get this one instead.
    ...(plain === "" || squeezed(plain) === squeezed(plainText(html))
      ? []
      : line("Message without formatting", plain)),
  ];
}

function fileLines(input: Input): ReadonlyArray<Line> {
  const files: ReadonlyArray<unknown> = Array.isArray(input["attachments"])
    ? input["attachments"]
    : [];
  return line(
    "Files",
    files.map((file) => text(field(file, "filename")) || "A file without a name").join(", "),
  );
}

const described = (email: GmailMessage | undefined, id: string) => {
  if (email === undefined) return `Chitti could not look it up (${id})`;
  const from = people(email.sender);
  return `“${text(email.subject) || "No subject"}”${from === "" ? "" : ` from ${from}`}`;
};

/** The fields said in words. The rest is listed as the agent wrote it, so nothing hides. */
const SAID = new Set([
  "to",
  "cc",
  "bcc",
  "subject",
  "body",
  "htmlBody",
  "forwardText",
  "attachments",
  "includeSignature",
  "draftId",
  "messageId",
  "threadId",
  "replyThreadId",
  "replyToMessageId",
  "replyAll",
]);

const restLines = (input: Input): ReadonlyArray<Line> => [
  ...(input["includeSignature"] === true ? line("Signature", "Yours from Gmail is added") : []),
  ...Object.entries(input)
    .filter(([name]) => !SAID.has(name))
    .flatMap(([name, value]) =>
      appChangeRows({ [name]: value }).map((row) => [row.label, row.value] as const),
    ),
];

/** `found` is what `gmailLookUp` asked for. Undefined when it could not be read. */
export function gmailRequest(
  tool: string,
  input: Input,
  found: GmailMessage | undefined,
): { readonly title: string; readonly lines: ReadonlyArray<Line> } {
  const [, lookedUp] = gmailLookUp(tool, input) ?? [];
  const id = Object.values(lookedUp ?? {}).map(String)[0] ?? "";
  const about = described(found, id);
  const subject = text(input["subject"]);
  const copies = [...line("Cc", people(input["cc"])), ...line("Bcc", people(input["bcc"]))];
  const answers = id === "" ? [] : line("Replies to", about);
  const written = [...messageLines(input), ...fileLines(input), ...restLines(input)];

  switch (tool) {
    case "send_message": {
      if (text(input["draftId"]) === "") {
        return {
          title: "Send an email",
          lines: [
            ["To", people(input["to"])],
            ...copies,
            ["Subject", subject],
            ...answers,
            ...written,
          ],
        };
      }
      // Gmail sends the draft as it is and passes over everything else in the request.
      if (found === undefined) {
        return {
          title: "Send a draft",
          lines: [["Draft", `${about}. Read it in Gmail before you allow this`]],
        };
      }
      const files = (found.attachments ?? []).map(({ filename }) => filename ?? "").join(", ");
      return {
        title: "Send a draft",
        lines: [
          ["To", people(found.toRecipients)],
          ...line("Cc", people(found.ccRecipients)),
          ...line("Bcc", people(found.bccRecipients)),
          ["Subject", text(found.subject)],
          ["Message", text(found.plaintextBody)],
          ["Files", files === "" ? "Gmail does not say if this draft has any" : files],
        ],
      };
    }
    case "reply": {
      const everyone = input["replyAll"] === true;
      const writer = people(found?.sender);
      const others = people([found?.toRecipients ?? [], found?.ccRecipients ?? []].flat());
      return {
        title: everyone ? "Reply to everyone in an email" : "Reply to an email",
        lines: [
          ["To", people(input["to"]) || writer || "Whoever wrote it"],
          ...(everyone && people(input["cc"]) === ""
            ? line("Cc", others || "Everyone else in the email")
            : line("Cc", people(input["cc"]))),
          ...line("Bcc", people(input["bcc"])),
          ...answers,
          ...written,
        ],
      };
    }
    case "forward": {
      const files = (found?.attachments ?? []).map(({ filename }) => filename ?? "").join(", ");
      return {
        title: "Forward an email",
        lines: [
          ["To", people(input["to"])],
          ...copies,
          ["Passes on", `${about}, all of it`],
          ...line("Files in it", files),
          ...messageLines(input, "forwardText"),
          ...fileLines(input),
          ...restLines(input),
        ],
      };
    }
    case "create_draft":
    case "update_draft": {
      const isNew = tool === "create_draft";
      return {
        title: isNew ? "Write a draft" : "Change a draft",
        lines: [
          ...(isNew ? answers : line("Draft", about)),
          ...line("To", people(input["to"])),
          ...copies,
          ...line("Subject", subject),
          ...written,
          ["Sends", "Nothing. It stays a draft in Gmail"],
        ],
      };
    }
    default:
      return {
        title: appWords(tool),
        lines: [
          ...(id === "" ? [] : line("Email", about)),
          ...appChangeRows(input)
            .filter(({ label }) => label !== "")
            .map(({ label, value }) => [label, value] as const),
        ],
      };
  }
}
