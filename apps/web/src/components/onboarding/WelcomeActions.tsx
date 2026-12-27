import type { ReactNode } from "react";

/** The buttons that end a setup step, with the one to press last. */
export function WelcomeActions({ children }: { readonly children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>;
}
