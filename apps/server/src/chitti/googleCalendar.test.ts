import { describe, expect, it } from "vite-plus/test";

import { answeredEvent, plainNotes, readGoogleEvent } from "./googleCalendar.ts";

describe("googleCalendar", () => {
  it("finds the event in every form Claude passes an answer on", () => {
    const event = { id: "abc", summary: "Dentist", start: {} };
    const text = JSON.stringify(event);
    for (const output of [
      { content: text, structuredContent: event },
      { content: text },
      { content: [{ type: "text", text }] },
      [{ type: "text", text }],
      text,
    ]) {
      expect(answeredEvent(output)).toEqual({ id: "abc", title: "Dentist" });
    }
    expect(answeredEvent({ content: "{}" })).toBeNull();
    expect(answeredEvent(undefined)).toBeNull();
  });

  it("reads notes written with formatting as plain text", () => {
    expect(plainNotes("Bring:<br><ul><li>card</li><li>x-ray &amp; notes</li></ul>")).toBe(
      "Bring:\n- card\n- x-ray & notes",
    );
    expect(plainNotes("a < b and c > d")).toBe("a < b and c > d");
  });

  it("links only to web pages, and leaves out what was cancelled", () => {
    const event = {
      id: "abc",
      start: { dateTime: "2027-01-05T09:00:00-05:00" },
      end: { dateTime: "2027-01-05T10:00:00-05:00" },
      htmlLink: "javascript:alert(1)",
      attendees: [{ email: "me@example.com", self: true, responseStatus: "needsAction" }],
    };
    expect(readGoogleEvent(event, "own")).toMatchObject({
      title: "",
      link: null,
      answer: "waiting",
    });
    expect(readGoogleEvent({ ...event, status: "cancelled" }, "own")).toBeNull();
  });
});
