import { describe, expect, it } from "vite-plus/test";

import { MAIL_PROVIDERS, readCode } from "./mailProviders";

const google = { letters: "letters" } as const;
const fastmail = { letters: "lettersAndNumbers" } as const;

describe("readCode", () => {
  it("takes a code the way each provider shows it", () => {
    for (const text of ["abcd efgh ijkl mnop", " abcdefghijklmnop\n", "abcd-efgh-ijkl-mnop"]) {
      expect(readCode(google, text)).toEqual({ kind: "code", code: "abcdefghijklmnop" });
    }
    expect(readCode(fastmail, "ab12 cd34 ef56 gh78")).toEqual({
      kind: "code",
      code: "ab12cd34ef56gh78",
    });
  });

  it("waits while a code is being typed", () => {
    expect(readCode(google, "")).toEqual({ kind: "part" });
    expect(readCode(google, "abcd efgh ij")).toEqual({ kind: "part" });
  });

  it("knows a normal password when it sees one, so that it is never sent", () => {
    for (const text of ["Summer2026!", "hunter2", "abcdefghijklmnopq", "ab12 cd34 ef56 gh78"]) {
      expect(readCode(google, text)).toEqual({ kind: "other" });
    }
    expect(readCode(fastmail, "correct_horse")).toEqual({ kind: "other" });
  });
});

it("opens every provider's own page over an encrypted connection", () => {
  for (const { page, help, imap, smtp } of MAIL_PROVIDERS) {
    for (const url of [page.url, help.fix?.url ?? page.url]) expect(url).toMatch(/^https:\/\//);
    expect([imap.security, smtp.security]).not.toContain("none");
  }
});
