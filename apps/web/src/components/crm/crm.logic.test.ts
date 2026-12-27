import { ChittiCustomerId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { changedFields, suggestedFields, toCsv } from "./crm.logic";

const ada = {
  id: ChittiCustomerId.make("ada"),
  name: "Ada",
  company: "",
  email: "ada@example.com",
  phone: "",
  stage: "lead",
  nextStep: "Call",
  nextStepOn: "",
  createdAt: 1,
  updatedAt: 1,
} as const;

describe("crm logic", () => {
  it("shows only what accepting would change", () => {
    const rows = suggestedFields({
      customer: ada,
      change: {
        kind: "updateCustomer",
        customerId: ada.id,
        changes: { stage: "talking", email: "ada@example.com", nextStep: "" },
        note: "Wants a demo",
      },
    });
    expect(rows).toEqual([
      { field: "stage", before: "lead", after: "talking" },
      { field: "nextStep", before: "Call", after: "" },
      { field: "notes", before: "", after: "Wants a demo" },
    ]);
  });

  it("saves only edited fields", () => {
    const { id: _id, createdAt: _created, updatedAt: _updated, ...fields } = ada;
    const before = { ...fields, notes: "" };
    expect(changedFields(before, { ...before, name: "Ada ", phone: "+1 555" })).toEqual({
      phone: "+1 555",
    });
  });

  it("writes cells a spreadsheet cannot run", () => {
    expect(toCsv([["=HYPERLINK(1)", 'Say "hi", Bo', "+1 555", "a\nb", "Zoë"]])).toBe(
      '\uFEFF\'=HYPERLINK(1),"Say ""hi"", Bo",\'+1 555,"a\nb",Zoë\r\n',
    );
  });
});
