import type { ChittiRoomMessage } from "@t3tools/contracts/chittiRoom";
import { describe, expect, it } from "vite-plus/test";

import { mentionBeforeCaret, withEarlierPage, withNewestPage } from "./room.logic";

const page = (from: number, to: number, hasEarlier = false) => ({
  messages: Array.from({ length: to - from + 1 }, (_, index): ChittiRoomMessage => ({
    seq: from + index,
    kind: "user",
    agentId: null,
    text: "",
    createdAt: 0,
  })),
  hasEarlier,
});

describe("room pages", () => {
  it("keeps what was scrolled back to while the newest page moves on", () => {
    const back = withEarlierPage(withNewestPage(null, page(5, 8, true)), page(1, 4));
    expect(withNewestPage(back, page(7, 10, true))).toEqual(page(1, 10));
  });

  it("starts again from the newest page when messages in between were missed", () => {
    expect(withNewestPage(page(1, 4), page(9, 12, true))).toEqual(page(9, 12, true));
  });
});

describe("mentionBeforeCaret", () => {
  it("finds a name being typed, and ignores addresses and finished names", () => {
    expect(mentionBeforeCaret("ask @Mi", 7)).toEqual({ start: 4, query: "Mi" });
    expect(mentionBeforeCaret("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionBeforeCaret("sam@home", 8)).toBeNull();
    expect(mentionBeforeCaret("@Mira ", 6)).toBeNull();
  });
});
