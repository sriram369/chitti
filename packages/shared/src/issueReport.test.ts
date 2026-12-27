import { expect, it } from "vite-plus/test";

import { issueReportUrl, removePrivateDetails } from "./issueReport.ts";

it.each([
  ["open '/Users/ann/Secret Plans/a b.ts' failed", "open '[file]' failed"],
  ["at run (/Users/ann/Secret Plans/a.ts:10:5)", "at run ([file]:10:5)"],
  [
    "at a (file:///Users/ann/My Apps/Chitti.app/Contents/app.asar/b.mjs:1:2)",
    "at a (app.asar/b.mjs:1:2)",
  ],
  ["C:\\Users\\Ann Lee\\Secret\\a.ts:3", "[file]:3"],
  ["file:///home/ann/secret/a.ts", "file://[file]"],
  ["cannot read ~/.chitti/mail/ann.eml", "cannot read [file]"],
  ["mail from ann.lee+x@example.co.uk bounced", "mail from [email] bounced"],
  ["GET https://user:pw@ann-mac.local:3775/api?token=abc#k=1 failed", "GET /api failed"],
  ["Authorization: Bearer abc.def", "Authorization: Bearer [removed]"],
  ['{"apiKey": "my key 1", "n": 1}', '{"apiKey": [removed], "n": 1}'],
  ["password=hunter2 rejected", "password=[removed] rejected"],
  ["used sk-ant-abc123DEF456 here", "used [removed] here"],
  ["id 0f8fad5bd9cb469fa16570867728950e gone", "id [removed] gone"],
  ["no such user: Ann", "no such user: [name]"],
])("removes private details from %j", (text, expected) => {
  expect(removePrivateDetails(text, ["ann"])).toBe(expected);
});

it("keeps what helps to find the bug", () => {
  const text =
    "Error: listen EADDRINUSE: address already in use 127.0.0.1:3775\n    at Server.setupListenHandle (node:net:2008:16)\n    at main (/Applications/Chitti.app/Contents/Resources/app.asar/bin.mjs:12:3)";
  expect(removePrivateDetails(text, ["ann"])).toBe(
    text.replace("/Applications/Chitti.app/Contents/Resources/", ""),
  );
});

it("fits any error into an address GitHub accepts", () => {
  const url = issueReportUrl({
    title: "Chitti couldn't start",
    version: "1.2.3",
    system: "Mac",
    error: "é\ud83d\n😀".repeat(5_000),
  });
  expect(url.length).toBeLessThan(8_000);
  const filled = new URL(url).searchParams;
  expect(filled.get("version")).toBe("1.2.3");
  expect(filled.get("error")).toMatch(/^é.*\[cut\]$/s);
});
