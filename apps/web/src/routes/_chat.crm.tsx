import { createFileRoute } from "@tanstack/react-router";

import { CrmPage } from "../components/crm/CrmPage";
import { crmSearchFromUrl } from "../components/crm/crmSearch";

export const Route = createFileRoute("/_chat/crm")({
  validateSearch: crmSearchFromUrl,
  component: CrmPage,
});
