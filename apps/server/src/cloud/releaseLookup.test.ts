import { expect, it } from "@effect/vitest";
import { ServerNpmReleaseError } from "@t3tools/contracts/server";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Result from "effect/Result";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as ReleaseLookup from "./releaseLookup.ts";

const RELEASES = "https://api.github.com/repos/sriram369/chitti/releases";
const manifestUrl = (version: string) =>
  `https://github.com/sriram369/chitti/releases/download/v${version}/chitti-release.json`;

/** Answers each URL from `pages`, and records what was asked for. */
const makeService = (pages: Readonly<Record<string, () => Response>>) => {
  const urls: Array<string> = [];
  const client = HttpClient.make((request) => {
    urls.push(request.url);
    const url = request.url.startsWith(RELEASES) ? RELEASES : request.url;
    const answer = pages[url]?.() ?? new Response("Not Found", { status: 404 });
    return Effect.succeed(HttpClientResponse.fromWeb(request, answer));
  });
  return ReleaseLookup.make().pipe(
    Effect.provideService(HttpClient.HttpClient, client),
    Effect.map((service) => ({ service, urls })),
  );
};

const index = () =>
  Response.json([
    { tag_name: "v0.3.0-nightly.20270102.1" },
    { tag_name: "v0.2.0" },
    { tag_name: "v0.1.0" },
  ]);

it.effect("finds the newest release of a track and the database it needs, once a minute", () =>
  Effect.gen(function* () {
    const { service, urls } = yield* makeService({
      [RELEASES]: index,
      [manifestUrl("0.2.0")]: () => Response.json({ version: "0.2.0", databaseMigration: 42 }),
    });
    const release = { version: "0.2.0", databaseMigration: 42 };
    expect(yield* service.get({ spec: "latest" })).toEqual(release);
    expect(yield* service.get({ spec: "latest" })).toEqual(release);
    expect(urls).toHaveLength(2);
    yield* TestClock.adjust("1 minute");
    expect(yield* service.get({ spec: "latest" })).toEqual(release);
    expect(urls).toHaveLength(4);
  }),
);

it.effect("tells a version that was never published from one it could not check", () =>
  Effect.gen(function* () {
    const { service } = yield* makeService({
      [manifestUrl("0.2.0")]: () => new Response("", { status: 503 }),
      [manifestUrl("0.1.0")]: () => Response.json({ version: "9.9.9" }),
    });
    expect(yield* service.get({ spec: "0.0.9" })).toBeNull();
    for (const spec of ["0.2.0", "0.1.0", "--registry=https://example.com"]) {
      const found = yield* service.get({ spec }).pipe(Effect.result);
      expect(Result.isFailure(found) && found.failure).toBeInstanceOf(ServerNpmReleaseError);
    }
  }),
);

it.effect("gives up on a download that never ends, and asks again the next time", () =>
  Effect.gen(function* () {
    let answers = 0;
    const { service } = yield* makeService({
      [manifestUrl("0.2.0")]: () => {
        answers += 1;
        return answers === 1
          ? new Response(new ReadableStream())
          : Response.json({ version: "0.2.0" });
      },
    });
    const stalled = yield* service.get({ spec: "0.2.0" }).pipe(Effect.result, Effect.forkChild);
    yield* TestClock.adjust("15 seconds");
    expect(Result.isFailure(yield* Fiber.join(stalled))).toBe(true);
    expect(yield* service.get({ spec: "0.2.0" })).toEqual({ version: "0.2.0" });
  }),
);
