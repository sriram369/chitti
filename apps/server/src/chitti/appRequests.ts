/**
 * What an agent sends to one of the person's apps, sorted into what keeps the
 * connection going, a tool to look at first, and what Chitti does not pass on.
 */
import type { ChittiMcpAppId } from "@t3tools/contracts/chittiApps";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/**
 * The tools that only read, so an agent may use them without asking. Our own list: what an app says
 * about its tools is a claim, and one it adds later asks until somebody here has looked at it.
 */
const READING_TOOLS: Readonly<Record<ChittiMcpAppId, ReadonlySet<string>>> = {
  // https://developers.notion.com/guides/mcp/tools-faqs
  notion: new Set(
    [
      "ai-search",
      "calendar-list-calendar-resources",
      "calendar-list-calendars",
      "calendar-list-contacts",
      "calendar-list-coworkers-events",
      "calendar-list-events",
      "connector-search",
      "download-attachment",
      "download-skill",
      "fetch",
      "get-async-task",
      "get-comments",
      "get-enabled-skills",
      "get-file-content",
      "get-file-download-urls",
      "get-groups",
      "get-self",
      "get-session-status",
      "get-suggested-edit",
      "get-teams",
      "get-tool-access",
      "get-users",
      "get-version-changes",
      "list-page-backlinks",
      "list-pages",
      "list-session-events",
      "memory-search",
      "query-data-sources",
      "query-meeting-notes",
      "query-sessions",
      "read-session-event",
      "search",
      "search-agents",
      "search-sessions",
      "view-version",
      "wait-session",
    ].map((name) => `notion-${name}`),
  ),
  linear: new Set([
    "get_attachment",
    "get_document",
    "get_initiative",
    "get_issue",
    "get_issue_status",
    "get_milestone",
    "get_project",
    "get_team",
    "get_user",
    "list_comments",
    "list_customers",
    "list_cycles",
    "list_documents",
    "list_initiatives",
    "list_issue_labels",
    "list_issue_statuses",
    "list_issues",
    "list_milestones",
    "list_project_labels",
    "list_projects",
    "list_teams",
    "list_users",
    "search_documentation",
  ]),
};

export const onlyReads = (app: ChittiMcpAppId, tool: string) => READING_TOOLS[app].has(tool);

type RequestId = string | number;

export type AppRequest =
  /** `body` is the message as Chitti read it, so the app cannot read another one in its place. */
  | { readonly kind: "pass"; readonly body: Uint8Array }
  | {
      readonly kind: "tool";
      readonly id: RequestId;
      readonly tool: string;
      readonly arguments: Readonly<Record<string, unknown>>;
      readonly body: Uint8Array;
    }
  | { readonly kind: "refuse"; readonly id: RequestId | null };

const JsonText = Schema.fromJsonString(Schema.Unknown);
const decodeJson = Schema.decodeUnknownOption(JsonText);
const encodeJson = Schema.encodeUnknownSync(JsonText);

const Message = Schema.Struct({
  id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite])),
  method: Schema.optionalKey(Schema.String),
  params: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
});
const decodeMessage = Schema.decodeUnknownOption(Message);
const decodeToolCall = Schema.decodeUnknownOption(
  Schema.Struct({
    name: Schema.String,
    arguments: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  }),
);

/** Everything in the protocol that is not a tool only reads. A method added later is refused. */
const READING_METHODS: ReadonlySet<string> = new Set([
  "initialize",
  "ping",
  "server/discover",
  "tools/list",
  "resources/list",
  "resources/read",
  "resources/templates/list",
  "resources/subscribe",
  "resources/unsubscribe",
  "prompts/list",
  "prompts/get",
  "completion/complete",
  "logging/setLevel",
]);

export function readAppRequest(
  body: Uint8Array,
  headers: Readonly<Record<string, string | undefined>>,
): AppRequest {
  const json = Option.getOrUndefined(decodeJson(new TextDecoder().decode(body)));
  const message = Option.getOrUndefined(decodeMessage(json));
  if (message === undefined) return { kind: "refuse", id: null };
  const { id, method, params } = message;
  const refuse = { kind: "refuse", id: id ?? null } as const;
  const read = new TextEncoder().encode(encodeJson(json));
  // An answer to something the app asked.
  if (method === undefined) return { kind: "pass", body: read };
  // An app may go by these headers alone, so they have to say what the message says.
  if ((headers["mcp-method"] ?? method) !== method) return refuse;
  if (method === "tools/call") {
    const call = Option.getOrUndefined(decodeToolCall(params));
    // Without an id nobody waits for the answer, but the app may still act on it.
    if (call === undefined || id === undefined) return refuse;
    if ((headers["mcp-name"] ?? call.name) !== call.name) return refuse;
    return { kind: "tool", id, tool: call.name, arguments: call.arguments ?? {}, body: read };
  }
  return READING_METHODS.has(method) || method.startsWith("notifications/")
    ? { kind: "pass", body: read }
    : refuse;
}

/** `resultType` is what newer versions of the protocol expect. Older ones ignore it. */
export const toolAnswer = (id: RequestId, text: string, isError = false) => ({
  jsonrpc: "2.0",
  id,
  result: { content: [{ type: "text", text }], isError, resultType: "complete" },
});

export const refusedAnswer = (id: RequestId | null) => ({
  jsonrpc: "2.0",
  id,
  error: { code: -32601, message: "Chitti does not pass this on to the app." },
});
