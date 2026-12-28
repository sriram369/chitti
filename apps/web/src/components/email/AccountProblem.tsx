import type { ChittiMailAccount } from "@t3tools/contracts/chittiMail";
import { T, Var } from "gt-react";

import { providerOf } from "./mailProviders";

/** Why an account does not work, in the words of someone who never heard of a mail server. */
export function AccountProblem({ account }: { readonly account: ChittiMailAccount }) {
  const provider = providerOf(account);
  if (!account.signedOut || provider === undefined) return account.problem;
  return provider.endsWithPassword ? (
    <T>
      <Var>{provider.company}</Var> signed Chitti out. This happens when you change your{" "}
      <Var>{provider.company}</Var> password.
    </T>
  ) : (
    <T>
      <Var>{provider.company}</Var> signed Chitti out. Your code no longer works there.
    </T>
  );
}
