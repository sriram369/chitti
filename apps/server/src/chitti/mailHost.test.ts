import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { findMailHost, ResolveMx } from "./mailHost.ts";

const mail: Record<string, ReadonlyArray<string>> = {
  "studio.example": ["ASPMX.L.GOOGLE.COM.", "alt1.aspmx.l.google.com"],
  "office.example": ["office-example.mail.protection.outlook.com"],
  "garden.example": ["in1-smtp.messagingengine.com"],
  "own.example": ["mail.own.example"],
  "trick.example": ["google.com.trick.example"],
};

it.effect("finds who runs the mail of an address", () =>
  Effect.gen(function* () {
    const asked: Array<string> = [];
    const find = (email: string) =>
      findMailHost(email).pipe(
        Effect.provideService(ResolveMx, async (domain) => {
          asked.push(domain);
          const servers = mail[domain];
          if (servers === undefined) throw new Error("ENOTFOUND");
          return servers;
        }),
      );
    for (const [email, host] of [
      ["Ann@Gmail.com ", "google"],
      ["ann@me.com", "icloud"],
      ["ann@yahoo.co.uk", "yahoo"],
      ["ann@yahoo.de", "yahoo"],
      ["ann@hotmail.co.uk", "microsoft"],
      ["not an address", null],
    ] as const) {
      assert.strictEqual(yield* find(email), host, email);
    }
    assert.deepStrictEqual(asked, [], "the big ones need no lookup");

    for (const [email, host] of [
      ["ann@studio.example", "google"],
      ["ann@office.example", "microsoft"],
      ["ann@garden.example", "fastmail"],
      ["ann@own.example", null],
      ["ann@trick.example", null],
      ["ann@nowhere.example", null],
    ] as const) {
      assert.strictEqual(yield* find(email), host, email);
    }
  }),
);
