import { describe, expect, it } from "vite-plus/test";

import { parseMoney, plainMoney } from "./money.ts";

describe("parseMoney", () => {
  it.each([
    ["1250", "USD", 125_000],
    ["1250.5", "USD", 125_050],
    ["1,250.50", "USD", 125_050],
    ["1.250,50", "EUR", 125_050],
    ["1 250,50", "EUR", 125_050],
    ["1,250", "USD", 125_000],
    ["1.250", "EUR", 125_000],
    ["1,250,000", "USD", 125_000_000],
    ["1250", "JPY", 1250],
    ["1,250", "JPY", 1250],
    ["1.250", "KWD", 1250],
    ["1,250", "KWD", 1_250_000],
  ])("reads %s %s", (text, currency, amount) => {
    expect(parseMoney(text, currency)).toBe(amount);
  });

  it.each([
    ["", "USD"],
    ["-5", "USD"],
    ["1.2.3", "USD"],
    ["1,25,000", "USD"],
    ["12.3456", "USD"],
    ["1250.505", "USD"],
    ["10.5", "JPY"],
    ["$10", "USD"],
    ["1e5", "USD"],
  ])("refuses %s %s", (text, currency) => {
    expect(parseMoney(text, currency)).toBeNull();
  });

  it("reads back what it wrote", () => {
    for (const currency of ["USD", "JPY", "KWD"]) {
      expect(parseMoney(plainMoney(1_234_567, currency), currency)).toBe(1_234_567);
    }
  });
});
