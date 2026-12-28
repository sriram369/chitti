/**
 * The apps a person connected in their Claude account, such as Google Calendar. Claude finds them
 * by itself, so nothing else in Chitti sees what an agent does there.
 */
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";

const ACCOUNT_APP_TOOL = /^mcp__claude_ai_(.+?)__(.+)$/;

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
  const [, app = "", tool = ""] = ACCOUNT_APP_TOOL.exec(input.tool_name) ?? [];
  if (READING_TOOLS[app]?.has(tool)) return {};
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: `This can change something in ${app.replaceAll("_", " ")}.`,
    },
  };
};

export const claudeAccountAppHooks = {
  PreToolUse: [{ matcher: "mcp__claude_ai_.*", hooks: [askBeforeChanging] }],
};
