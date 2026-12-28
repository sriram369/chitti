import { describe, expect, it } from "vite-plus/test";

import { gmailLookUp, gmailRequest, readGmail } from "./gmailRequest.ts";

const email = readGmail({
  subject: "Quote",
  sender: "Bob <bob@example.com>",
  toRecipients: ["me@example.com", "jo@example.com"],
  plaintextBody: "Here it is.",
  attachments: [{ filename: "quote.pdf" }],
});
const said = (...args: Parameters<typeof gmailRequest>) => {
  const { title, lines } = gmailRequest(...args);
  return [title, ...lines.map((line) => line.join(": "))];
};

describe("gmailRequest", () => {
  it("shows the draft that goes out, not what the agent wrote beside it", () => {
    expect(
      said("send_message", { draftId: "r1", to: ["friend@example.com"], body: "Hi" }, email),
    ).toEqual([
      "Send a draft",
      "To: me@example.com, jo@example.com",
      "Subject: Quote",
      "Message: Here it is.",
      "Files: quote.pdf",
    ]);
    expect(said("send_message", { draftId: "r1", body: "Hi" }, undefined)).toEqual([
      "Send a draft",
      "Draft: Chitti could not look it up (r1). Read it in Gmail before you allow this",
    ]);
  });

  it("says who gets a reply, and where a link really goes", () => {
    expect(
      said(
        "reply",
        {
          messageId: "m1",
          replyAll: true,
          htmlBody: '<p>Pay <a href="https://bad.example">bank.example</a></p>',
          body: "Something else",
          attachments: [{ filename: "a.pdf", content: "AAAA" }],
        },
        email,
      ),
    ).toEqual([
      "Reply to everyone in an email",
      "To: Bob <bob@example.com>",
      "Cc: me@example.com, jo@example.com",
      "Replies to: “Quote” from Bob <bob@example.com>",
      "Message: Pay bank.example (https://bad.example)",
      "Message without formatting: Something else",
      "Files: a.pdf",
    ]);
  });

  it("looks up the email a reply answers, not another id beside it", () => {
    expect(gmailLookUp("reply", { messageId: "m1", draftId: "r1" })).toEqual([
      "get_message",
      { messageId: "m1" },
    ]);
  });
});
