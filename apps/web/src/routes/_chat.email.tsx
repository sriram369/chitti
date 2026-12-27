import { createFileRoute } from "@tanstack/react-router";

import { EmailPage } from "../components/email/EmailPage";
import { emailSearchFromUrl } from "../components/email/emailSearch";

export const Route = createFileRoute("/_chat/email")({
  validateSearch: emailSearchFromUrl,
  component: EmailPage,
});
