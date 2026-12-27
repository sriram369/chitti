import type { ChittiMailError } from "@t3tools/contracts/chittiMail";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import * as ChittiMail from "../../../chitti/ChittiMail.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { MailToolkit } from "./tools.ts";

const DEFAULT_LIMIT = 25;
const TEXT_MAX_LENGTH = 40_000;

const toFailure = (error: ChittiMailError) =>
  new OrchestratorMcpFailure({
    code: error.reason === "internal" ? "orchestration_error" : "invalid_request",
    message: error.message,
  });

const isoTime = (at: number) => DateTime.formatIso(DateTime.makeUnsafe(at));

export const layer = McpToolAccess.toLayer(MailToolkit, {
  email_search: McpToolAccess.reads(({ query = "", view = "all", limit = DEFAULT_LIMIT }) =>
    Effect.gen(function* () {
      const mail = yield* ChittiMail.ChittiMail;
      const page = yield* mail.find({ search: query, view, limit });
      return {
        count: page.count,
        messages: page.messages.map(({ accountId: _account, date, ...message }) => ({
          ...message,
          date: isoTime(date),
        })),
      };
    }).pipe(Effect.mapError(toFailure)),
  ),
  email_read: McpToolAccess.reads(({ messageId }) =>
    Effect.gen(function* () {
      const mail = yield* ChittiMail.ChittiMail;
      const message = yield* mail.readAsAgent({ id: messageId });
      return {
        id: message.id,
        folder: message.folder,
        from: message.from,
        to: message.to,
        cc: message.cc,
        subject: message.subject,
        date: isoTime(message.date),
        text:
          message.text.length > TEXT_MAX_LENGTH
            ? `${message.text.slice(0, TEXT_MAX_LENGTH)}\n[The rest is left out.]`
            : message.text,
        files: message.files.map((file) => file.name),
      };
    }).pipe(Effect.mapError(toFailure)),
  ),
  email_draft: McpToolAccess.writes(
    ({ about, reason, ...fields }) =>
      Effect.gen(function* () {
        const { thread } = yield* McpInvocationContext.McpInvocationContext;
        const threads = yield* ThreadManagementService.ThreadManagementService;
        const mail = yield* ChittiMail.ChittiMail;
        // An unreadable chat costs the draft its author, not the draft.
        const shell =
          thread === undefined
            ? null
            : yield* threads.getThreadShell(thread.threadId).pipe(Effect.orElseSucceed(() => null));
        const draft = yield* mail
          .draftAsAgent({
            projectId: shell?.projectId ?? null,
            about: about ?? null,
            fields,
            reason,
          })
          .pipe(Effect.mapError(toFailure));
        return {
          draftId: draft.id,
          to: draft.to,
          subject: draft.subject,
          status: "waiting_for_user" as const,
        };
      }),
    { linkedCallers: { refused: "write email in this environment" } },
  ),
});
