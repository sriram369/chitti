/**
 * The apps a person connected in their Claude account, such as Google Calendar. Claude finds them
 * by itself, so nothing else in Chitti sees what an agent does there.
 */
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";
import type { ProviderInstance } from "@t3tools/provider-core/server/driver";
import { appChangeRows, appWords } from "@t3tools/shared/appChangeRows";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { gmailLookUp, gmailRequest, readGmail } from "./gmailRequest.ts";
import { calendarRequest, decodeGoogleEvent, zoneOf } from "./calendarRequest.ts";

/** The person waits for the question meanwhile. */
const LOOK_UP_TIMEOUT = "8 seconds";
const ACCOUNT_APP_TOOL = /^mcp__claude_ai_(.+?)__(.+)$/;

const accountAppTool = (toolName: string) => {
  const [, app = "", tool = ""] = ACCOUNT_APP_TOOL.exec(toolName) ?? [];
  return { app, appName: app.replaceAll("_", " "), tool };
};

/**
 * The tools that only read, by app. Every other tool asks the person first, so an app or a tool
 * nobody here has looked at is never used on its own.
 */
const READING_TOOLS: Readonly<Record<string, ReadonlySet<string>>> = {
  Google_Calendar: new Set([
    "get_event",
    "list_calendars",
    "list_events",
    "search_events",
    "suggest_time",
  ]),
  Gmail: new Set([
    "download_gmail_attachment",
    "get_draft",
    "get_message",
    "get_thread",
    "list_drafts",
    "list_labels",
    "search_threads",
  ]),
  Google_Drive: new Set([
    "download_file_content",
    "get_file_metadata",
    "get_file_permissions",
    "get_shared_drive_metadata",
    "list_file_revisions",
    "list_recent_files",
    "list_shared_drives",
    "read_file_content",
    "search_files",
  ]),
};

/** Asks in every access mode and for subagents too, which Claude's own modes do not. */
const askBeforeChanging: HookCallback = async (input) => {
  if (input.hook_event_name !== "PreToolUse") return {};
  const { app, appName, tool } = accountAppTool(input.tool_name);
  if (READING_TOOLS[app]?.has(tool)) return {};
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `This can change something in ${appName}.`,
    },
  };
};

export const claudeAccountAppHooks = {
  PreToolUse: [{ matcher: "mcp__claude_ai_.*", hooks: [askBeforeChanging] }],
};

type ReadAccountApp = NonNullable<ProviderInstance["readAccountApp"]>;

const CALENDAR = "Google_Calendar";
const GMAIL = "Gmail";

/** The question is asked without it too. It then says what could not be looked up. */
const lookUp = (
  read: ReadAccountApp | undefined,
  app: string,
  tool: string,
  sent: Readonly<Record<string, unknown>>,
) =>
  read === undefined
    ? Effect.undefined
    : read({ app, tool, arguments: sent }).pipe(
        Effect.timeout(LOOK_UP_TIMEOUT),
        Effect.catch((cause) =>
          Effect.logWarning("Could not look up what an agent wants to change.", {
            app,
            cause,
          }).pipe(Effect.as(undefined)),
        ),
      );

const gmailRequestOf = Effect.fn("claudeAccountApps.gmailRequest")(function* (
  tool: string,
  input: Readonly<Record<string, unknown>>,
  read: ReadAccountApp | undefined,
) {
  const wanted = gmailLookUp(tool, input);
  const found = wanted === undefined ? undefined : yield* lookUp(read, "Gmail", ...wanted);
  return gmailRequest(tool, input, found === undefined ? undefined : readGmail(found));
});

/** A week without anything in it, for an answer that says only which zone the calendar is in. */
const NO_EVENTS = {
  startTime: "1971-01-01T00:00:00",
  endTime: "1971-01-02T00:00:00",
  pageSize: 1,
};

const calendarRequestOf = Effect.fn("claudeAccountApps.calendarRequest")(function* (
  tool: string,
  input: Readonly<Record<string, unknown>>,
  read: ReadAccountApp | undefined,
) {
  const ask = (name: string, sent: Readonly<Record<string, unknown>>) =>
    lookUp(read, "Google Calendar", name, sent);
  const { eventId, calendarId } = input;
  const [event, calendar] = yield* Effect.all(
    [
      typeof eventId === "string"
        ? ask("get_event", { eventId, ...(typeof calendarId === "string" ? { calendarId } : {}) })
        : Effect.undefined,
      ask("list_events", NO_EVENTS),
    ],
    { concurrency: 2 },
  );
  return calendarRequest(tool, input, {
    before: Option.getOrUndefined(decodeGoogleEvent(event)),
    calendarZone: zoneOf(calendar),
    ownZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
    now: yield* Clock.currentTimeMillis,
  });
});

/** All of what an agent wants to do in an account app, for the person who decides. */
export const claudeAccountAppRequest = Effect.fn("claudeAccountAppRequest")(function* (
  toolName: string,
  toolInput: Readonly<Record<string, unknown>>,
  read?: ReadAccountApp,
) {
  if (!ACCOUNT_APP_TOOL.test(toolName)) return undefined;
  const { app, appName, tool } = accountAppTool(toolName);
  const inWords =
    app === CALENDAR
      ? yield* calendarRequestOf(tool, toolInput, read)
      : app === GMAIL
        ? yield* gmailRequestOf(tool, toolInput, read)
        : undefined;
  const rows =
    inWords?.lines ??
    appChangeRows(toolInput)
      .filter(({ label }) => label !== "")
      .map(({ label, value }) => [label, value] as const);
  const title = inWords?.title ?? appWords(tool);
  return {
    appRequest: { app: appName, title, rows: rows.map(([label, value]) => ({ label, value })) },
    prompt: [
      `${appName}: ${title}`,
      // Set in, so a line inside a value cannot pass for another entry.
      ...rows.map(
        ([label, value]) => `${label}: ${value.replaceAll(/\r\n|[\n\r\u2028\u2029]/g, "\n    ")}`,
      ),
    ].join("\n"),
  };
});
