import { providerAuthReturnUrl } from "@t3tools/shared/providerAuthReturnUrl";

import { rawAsset } from "../rawAsset.ts";

const template = rawAsset("auth/signInCallback.raw.html");

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/gu,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );

/** The page a browser lands on after a sign-in. It drops the code from the address bar. */
export function signInCallbackPage(input: {
  readonly success: boolean;
  readonly title: string;
  readonly description: string;
  readonly nonce: string;
  /** The redirect's own path, which stays in the address bar. */
  readonly path: string;
  /** Where in Chitti a browser client goes back to. */
  readonly returnUrl?: string | undefined;
}) {
  const destination = providerAuthReturnUrl(input.returnUrl);
  const values: Record<string, string> = {
    title: escapeHtml(input.title),
    description: escapeHtml(input.description),
    nonce: escapeHtml(input.nonce),
    path: escapeHtml(input.path),
    status: input.success ? "success" : "failure",
    icon: input.success ? "m5 12 4 4L19 6" : "m6 6 12 12M6 18 18 6",
    refresh:
      input.success && destination
        ? `<meta http-equiv="refresh" content="1;url=${escapeHtml(destination)}">`
        : "",
    link: destination ? `<a href="${escapeHtml(destination)}">Return to Chitti</a>` : "",
  };
  return template.replace(/__([a-z]+)__/g, (_, key: string) => values[key]!);
}

export const signInCallbackHeaders = (nonce: string) => ({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
  "x-content-type-options": "nosniff",
});
