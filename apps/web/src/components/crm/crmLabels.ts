import type { ChittiCustomerStage } from "@t3tools/contracts/chittiCrm";
import { type Msg, msg } from "gt-react";

import type { CustomerField } from "./crm.logic";

export const STAGE_LABELS: Record<ChittiCustomerStage, string | Msg> = {
  lead: msg({ context: "stage of a customer: may become one" })`Lead`,
  talking: msg({ context: "stage of a customer: in conversation" })`In talks`,
  customer: msg({ context: "stage of a customer: buys from us" })`Active`,
  past: msg({ context: "stage of a customer: no longer buys" })`Past`,
};

export const FIELD_LABELS: Record<CustomerField, string | Msg> = {
  name: msg("Name"),
  company: msg("Company"),
  email: msg("Email"),
  phone: msg("Phone"),
  stage: msg({ context: "how far along a customer is" })`Stage`,
  nextStep: msg("Next step"),
  nextStepOn: msg("Next step on"),
  notes: msg("Notes"),
};
