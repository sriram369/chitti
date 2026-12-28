// oxlint-disable effecttsgo/node-builtin-import -- OAuth loopback listener uses Node APIs.
import * as NodeHttp from "node:http";

import { oauthCallbackUrl } from "@t3tools/shared/oauthCallback";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { signInCallbackHeaders, signInCallbackPage } from "../auth/SignInCallbackPage.ts";

const PATH = "/callback";

export class McpSignInCallbackError extends Schema.TaggedError<McpSignInCallbackError>()(
  "McpSignInCallbackError",
  { port: Schema.Number, cause: Schema.Defect() },
) {}

/** What the browser shows once the sign-in it carried ended. */
export interface McpSignInPage {
  readonly success: boolean;
  readonly title: string;
  readonly description: string;
}

export interface McpSignInCallback {
  /** Where the sign-in server sends the browser: this computer, while the scope is open. */
  readonly redirectUri: string;
  /** The address the browser came back with, and how to answer it once the sign-in ended. */
  readonly received: Effect.Effect<{
    readonly url: string;
    readonly reply: (page: McpSignInPage) => Effect.Effect<void>;
  }>;
}

/**
 * Listens on this computer only, for the one browser request that answers this sign-in. Anything
 * else is refused without ending it, so a stray request can't use it up. `port` is 0 for any free one.
 */
export const listen = Effect.fn("McpSignInCallback.listen")(function* (input: {
  readonly state: string;
  readonly nonce: string;
  readonly port: number;
}) {
  const received = yield* Deferred.make<{
    readonly url: string;
    readonly response: NodeHttp.ServerResponse;
  }>();
  let used = false;
  let redirectUri = "";
  const server = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () =>
        new Promise<NodeHttp.Server>((resolve, reject) => {
          const listener = NodeHttp.createServer((request, response) => {
            const url = URL.parse(request.url ?? "/", redirectUri);
            if (request.method !== "GET" || url?.pathname !== PATH) {
              response.writeHead(404).end();
              return;
            }
            if (used) {
              response.writeHead(410).end("This sign-in is over. Go back to Chitti.");
              return;
            }
            try {
              oauthCallbackUrl(url.toString(), redirectUri, input.state);
            } catch {
              response.writeHead(400).end("This response does not belong to the active sign-in.");
              return;
            }
            used = true;
            Deferred.doneUnsafe(received, Effect.succeed({ url: url.toString(), response }));
          });
          listener.once("error", reject);
          listener.listen(input.port, "127.0.0.1", () => resolve(listener));
        }),
      catch: (cause) => new McpSignInCallbackError({ port: input.port, cause }),
    }),
    (listener) =>
      Effect.promise(
        () =>
          new Promise<void>((resolve) => {
            listener.close(() => resolve());
            listener.closeAllConnections();
          }),
      ),
  );
  const address = server.address();
  const port = address !== null && typeof address === "object" ? address.port : input.port;
  redirectUri = `http://127.0.0.1:${port}${PATH}`;
  return {
    redirectUri,
    received: Deferred.await(received).pipe(
      Effect.map(({ url, response }) => ({
        url,
        reply: (page: McpSignInPage) =>
          Effect.promise(
            () =>
              new Promise<void>((resolve) => {
                if (response.destroyed) return resolve();
                response.once("close", resolve);
                response
                  .writeHead(200, { ...signInCallbackHeaders(input.nonce), connection: "close" })
                  .end(signInCallbackPage({ ...page, nonce: input.nonce, path: PATH }));
              }),
          ),
      })),
    ),
  } satisfies McpSignInCallback;
});
