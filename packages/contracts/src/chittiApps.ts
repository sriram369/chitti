import * as Schema from "effect/Schema";

import {
  ChittiAgentId,
  ChittiAppChangeId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

/** The apps a person can connect that speak MCP and take a sign-in in the browser. */
export const CHITTI_MCP_APPS = {
  notion: { name: "Notion", url: "https://mcp.notion.com/mcp" },
  linear: { name: "Linear", url: "https://mcp.linear.app/mcp" },
} as const;
export const ChittiMcpAppId = Schema.Literals(["notion", "linear"]);
export type ChittiMcpAppId = typeof ChittiMcpAppId.Type;

/**
 * The app behind an MCP address. By host, so the same app under another path or name is held to
 * the same rules.
 */
export function chittiAppAt(address: string): ChittiMcpAppId | undefined {
  if (!URL.canParse(address)) return undefined;
  // A name with a dot at its end is the same host.
  const host = new URL(address).hostname.replace(/\.$/, "");
  return ChittiMcpAppId.literals.find((id) => new URL(CHITTI_MCP_APPS[id].url).hostname === host);
}

/** Something an agent asked to change in an app. It happens only when the person allows it. */
export const ChittiAppChange = Schema.Struct({
  id: ChittiAppChangeId,
  /** Null when it came from a chat that is no agent's. */
  agentId: Schema.NullOr(ChittiAgentId),
  threadId: ThreadId,
  app: ChittiMcpAppId,
  tool: TrimmedNonEmptyString,
  title: TrimmedNonEmptyString,
  arguments: Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
  createdAt: Schema.Int,
});
export type ChittiAppChange = typeof ChittiAppChange.Type;

export const ChittiAppChangeTarget = Schema.Struct({ id: ChittiAppChangeId });
export type ChittiAppChangeTarget = typeof ChittiAppChangeTarget.Type;

export const ChittiAppChangeListInput = Schema.Struct({});
/** Oldest first. */
export const ChittiAppChangeListResult = Schema.Struct({ changes: Schema.Array(ChittiAppChange) });
export type ChittiAppChangeListResult = typeof ChittiAppChangeListResult.Type;

/** `refused` is the app's own answer: it was asked and said no. */
export const ChittiAppChangeAnswer = Schema.Struct({
  outcome: Schema.Literals(["done", "refused"]),
  detail: Schema.String,
});
export type ChittiAppChangeAnswer = typeof ChittiAppChangeAnswer.Type;

/** The apps in the person's Claude account that Chitti lists, by the name Claude gives them. */
export const CHITTI_CLAUDE_APPS = {
  "google-calendar": "Google Calendar",
  gmail: "Gmail",
} as const;
export const ChittiClaudeAppId = Schema.Literals(["google-calendar", "gmail"]);
export type ChittiClaudeAppId = typeof ChittiClaudeAppId.Type;

/** Which of them the person connected in the Claude account their agents run on. */
export const ChittiClaudeAppsResult = Schema.Struct({
  signedIn: Schema.Boolean,
  connected: Schema.Array(ChittiClaudeAppId),
});
export type ChittiClaudeAppsResult = typeof ChittiClaudeAppsResult.Type;

/** The code the person types on GitHub's page, then how it ended. */
export const ChittiGitHubSignIn = Schema.Union([
  Schema.Struct({ step: Schema.Literal("code"), code: Schema.String, url: Schema.String }),
  Schema.Struct({ step: Schema.Literals(["done", "failed"]) }),
]);
export type ChittiGitHubSignIn = typeof ChittiGitHubSignIn.Type;

export class ChittiAppsError extends Schema.TaggedError<ChittiAppsError>()("ChittiAppsError", {
  reason: Schema.Literals([
    "invalid",
    "not_found",
    "conflict",
    "sign_in",
    "unreachable",
    "internal",
  ]),
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
