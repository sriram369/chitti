import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { DraftSaver, linkedText, mailtoFields, messageDocument } from "./email.logic";

describe("reading an email", () => {
  it("lets nothing load from the web until the person asks for pictures", () => {
    const sealed = messageDocument("<p>Hi</p>", false);
    expect(sealed).toContain("default-src 'none'; style-src 'unsafe-inline'; img-src data:\"");
    expect(messageDocument("<p>Hi</p>", true)).toContain('img-src data: https: http:"');
  });

  it("finds web addresses without the sentence around them", () => {
    const text = "See https://example.com/a?b=1, or (https://example.org).";
    const parts = linkedText(text);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.flatMap(({ url }) => (url === null ? [] : [url]))).toEqual([
      "https://example.com/a?b=1",
      "https://example.org",
    ]);
  });

  it("takes only the address and the subject from a mailto link", () => {
    expect(mailtoFields("mailto:ann%40example.com?subject=Hi%20there&bcc=spy@example.com")).toEqual(
      { to: "ann@example.com", subject: "Hi there" },
    );
    expect(mailtoFields("https://example.com")).toBeNull();
  });
});

describe("DraftSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for a pause and saves only what changed", async () => {
    const save = vi.fn(async () => true);
    const saver = new DraftSaver<{ to: string; body: string }>(save);
    saver.change({ body: "H" });
    saver.change({ body: "Hi" });
    expect(save).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(save.mock.calls).toEqual([[{ body: "Hi" }]]);
  });

  it("does not lose what could not be saved, and keeps newer words", async () => {
    const answers = [false, true];
    const save = vi.fn(async () => answers.shift() ?? true);
    const saver = new DraftSaver<{ to: string; body: string }>(save);
    saver.change({ to: "ann@example.com", body: "old" });
    const first = saver.flush();
    await Promise.resolve();
    saver.change({ body: "new" });
    expect(await first).toBe(false);
    expect(await saver.flush()).toBe(true);
    expect(save.mock.calls.at(-1)).toEqual([{ to: "ann@example.com", body: "new" }]);
  });
});
