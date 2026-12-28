/**
 * The address an OAuth sign-in sent the browser back to, as the user pasted it,
 * if it answers this sign-in: the redirect's own address, its one state, and
 * one code or one error. Throws otherwise.
 */
export function oauthCallbackUrl(value: string, redirectUri: string, state: string) {
  const expected = new URL(redirectUri);
  const callback = pastedUrl(value, expected.protocol);
  const states = callback.searchParams.getAll("state");
  const codes = callback.searchParams.getAll("code");
  const errors = callback.searchParams.getAll("error");
  if (
    value.length > 16_384 ||
    callback.origin !== expected.origin ||
    callback.pathname !== expected.pathname ||
    callback.username ||
    callback.password ||
    callback.hash ||
    states.length !== 1 ||
    states[0] !== state ||
    !(
      (codes.length === 1 && Boolean(codes[0]) && errors.length === 0) ||
      (errors.length === 1 && Boolean(errors[0]) && codes.length === 0)
    )
  )
    throw new Error("This redirect URL does not belong to the current sign-in.");
  return callback;
}

/**
 * What a client needs to catch the browser's return from a sign-in another computer started: the
 * page to open, the loopback redirect it ends on and its state. Undefined when it can't be caught.
 */
export function loopbackSignIn(authorizationUrl: string) {
  const url = authorizationUrl.length > 16_384 ? null : URL.parse(authorizationUrl);
  if (url === null || url.username || url.password) return undefined;
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) return undefined;
  const states = url.searchParams.getAll("state");
  const redirects = url.searchParams.getAll("redirect_uri");
  const [state] = states;
  const [redirectUri] = redirects;
  if (states.length !== 1 || redirects.length !== 1 || !state || !redirectUri) return undefined;
  const port = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/[\w/-]*callback$/u.exec(redirectUri)?.[1];
  if (port === undefined || Number(port) < 1024 || Number(port) > 65_535) return undefined;
  return { authorizationUrl: url.toString(), redirectUri, state };
}

/** A URL copied from an address bar, which can hide its `http://`. Throws if it isn't one. */
export function pastedUrl(value: string, protocol = "http:") {
  const pasted = value.trim();
  return new URL(/^[a-z][a-z\d+.-]*:\/\//iu.test(pasted) ? pasted : `${protocol}//${pasted}`);
}
