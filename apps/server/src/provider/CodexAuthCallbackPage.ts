import { providerAuthReturnUrl } from "@t3tools/shared/providerAuthReturnUrl";

import { signInCallbackPage } from "../auth/SignInCallbackPage.ts";

export const codexAuthReturnUrl = providerAuthReturnUrl;

export function codexAuthCallbackPage(
  success: boolean,
  returnUrl: string | undefined,
  nonce: string,
) {
  return signInCallbackPage({
    success,
    title: success ? "You're signed in" : "Sign-in couldn't finish",
    description: success
      ? codexAuthReturnUrl(returnUrl)
        ? "Returning to Chitti. You're ready to continue."
        : "Return to Chitti to continue. You can close this tab."
      : "Return to Chitti and try signing in again.",
    nonce,
    path: "/auth/callback",
    returnUrl,
  });
}
