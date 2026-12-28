/**
 * Email. `chitti-core mail` talks to the mail servers, keeps the newest messages and the drafts,
 * and has the passwords in the system's keychain.
 *
 * Agents reach `find`, `readAsAgent` and `draftAsAgent` only. Nothing they can call sends an email.
 */
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  ChittiMailAccount,
  type ChittiMailAccountListResult,
  ChittiMailAccountTarget,
  type ChittiMailAccountUpdateInput,
  type ChittiMailActInput,
  type ChittiMailAttachInput,
  ChittiMailAttachResult,
  type ChittiMailConnectInput,
  type ChittiMailDetachInput,
  ChittiMailDraft,
  type ChittiMailDraftCreateInput,
  type ChittiMailDraftListResult,
  type ChittiMailDraftSaveInput,
  type ChittiMailDraftTarget,
  ChittiMailError,
  ChittiMailFilePart,
  type ChittiMailFindHostInput,
  type ChittiMailFindHostResult,
  type ChittiMailMessageTarget,
  type ChittiMailNotice,
  ChittiMailOpened,
  ChittiMailPage,
  type ChittiMailQuery,
  type ChittiMailReadFileInput,
} from "@t3tools/contracts/chittiMail";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as ChittiCore from "./ChittiCore.ts";
import { findMailHost } from "./mailHost.ts";

/** A new sign-in tries two servers, and each may take its time to answer. */
const REQUEST_TIMEOUT = Duration.seconds(100);
const RESTART_DELAY = Duration.seconds(5);

type Live<A> = Stream.Stream<A, ChittiMailError>;
type Answer<A> = Effect.Effect<A, ChittiMailError>;

export class ChittiMail extends Context.Service<
  ChittiMail,
  {
    /** The streams send their answer again whenever email changes. */
    readonly accounts: () => Live<ChittiMailAccountListResult>;
    readonly messages: (input: ChittiMailQuery) => Live<ChittiMailPage>;
    readonly drafts: () => Live<ChittiMailDraftListResult>;
    readonly notices: () => Live<ChittiMailNotice>;
    /** Knows the big providers by their domain and finds the others by who takes the mail in. */
    readonly findHost: (input: ChittiMailFindHostInput) => Effect.Effect<ChittiMailFindHostResult>;
    readonly connect: (input: ChittiMailConnectInput) => Answer<ChittiMailAccountTarget>;
    readonly updateAccount: (input: ChittiMailAccountUpdateInput) => Answer<void>;
    /** Forgets the account, its messages, its drafts and its password. */
    readonly disconnect: (input: ChittiMailAccountTarget) => Answer<void>;
    readonly look: () => Answer<void>;
    readonly open: (input: ChittiMailMessageTarget) => Answer<ChittiMailOpened>;
    readonly act: (input: ChittiMailActInput) => Answer<void>;
    readonly readFile: (input: ChittiMailReadFileInput) => Answer<ChittiMailFilePart>;
    readonly createDraft: (input: ChittiMailDraftCreateInput) => Answer<ChittiMailDraft>;
    readonly saveDraft: (input: ChittiMailDraftSaveInput) => Answer<ChittiMailDraft>;
    readonly deleteDraft: (input: ChittiMailDraftTarget) => Answer<void>;
    readonly attach: (input: ChittiMailAttachInput) => Answer<ChittiMailAttachResult>;
    readonly detach: (input: ChittiMailDetachInput) => Answer<void>;
    /** Answers once it is on its way. The draft then says how it went. */
    readonly send: (input: ChittiMailDraftTarget) => Answer<void>;
    /** These see only the accounts that the person opened to agents. */
    readonly find: (input: ChittiMailQuery) => Answer<ChittiMailPage>;
    readonly readAsAgent: (input: ChittiMailMessageTarget) => Answer<ChittiMailOpened>;
    readonly draftAsAgent: (
      input: ChittiMailDraftCreateInput & {
        /** The project the asking chat is in. An agent's chats are all in its own. */
        readonly projectId: ProjectId | null;
        readonly reason: string;
      },
    ) => Answer<ChittiMailDraft>;
  }
>()("chitti/chitti/ChittiMail") {}

const AccountList = Schema.Array(ChittiMailAccount);
const DraftList = Schema.Array(ChittiMailDraft);
const isNotice = Schema.is(
  Schema.Struct({ kind: Schema.Literal("notice"), message: Schema.String }),
);

const fromCore = (error: ChittiCore.ChittiCoreError): ChittiMailError =>
  error._tag === "ChittiCoreRefusedError"
    ? new ChittiMailError({ reason: error.code, message: error.reply })
    : new ChittiMailError({
        reason: "internal",
        message:
          "Chitti could not reach its email. Try again, and restart the app if it keeps happening.",
        cause: error,
      });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const path = yield* Path.Path;
  const records = yield* ChittiCore.ChittiCore;
  // Every change is read again in full, so slow subscribers need only the newest signal.
  const changes = yield* PubSub.sliding<void>(1);
  const notices = yield* PubSub.sliding<ChittiMailNotice>(16);
  const changed = PubSub.publish(changes, undefined).pipe(Effect.asVoid);
  const core = yield* ChittiCore.run({
    arguments: ["mail", "--database", path.join(config.stateDir, "mail.sqlite")],
    requestTimeout: REQUEST_TIMEOUT,
    onEvent: (event) =>
      isNotice(event)
        ? PubSub.publish(notices, { message: event.message }).pipe(Effect.asVoid)
        : changed,
    // Reading again starts it again, so new mail keeps arriving.
    onStop: Effect.delay(changed, RESTART_DELAY),
  });

  const ask = <A, I>(method: string, params: unknown, result: Schema.Codec<A, I>) =>
    core.request(method, params, result).pipe(Effect.mapError(fromCore));
  const act = (method: string, params: unknown) =>
    ask(method, params, Schema.Null).pipe(Effect.asVoid);

  const following = <A>(read: Answer<A>): Live<A> =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(read),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => read)),
        );
      }),
    );

  return ChittiMail.of({
    accounts: () =>
      following(
        ask("accounts.list", {}, AccountList).pipe(Effect.map((accounts) => ({ accounts }))),
      ),
    messages: (input) => following(ask("messages.list", input, ChittiMailPage)),
    drafts: () =>
      following(ask("drafts.list", {}, DraftList).pipe(Effect.map((drafts) => ({ drafts })))),
    notices: () => Stream.fromPubSub(notices),
    findHost: Effect.fn("ChittiMail.findHost")(function* ({ email }) {
      return { host: yield* findMailHost(email) };
    }),
    connect: Effect.fn("ChittiMail.connect")(({ password, ...input }) =>
      ask(
        "accounts.connect",
        { ...input, password: Redacted.value(password) },
        ChittiMailAccountTarget,
      ),
    ),
    updateAccount: Effect.fn("ChittiMail.updateAccount")(({ password, ...input }) =>
      act("accounts.update", {
        ...input,
        ...(password === undefined ? {} : { password: Redacted.value(password) }),
      }),
    ),
    disconnect: Effect.fn("ChittiMail.disconnect")((input) => act("accounts.disconnect", input)),
    look: Effect.fn("ChittiMail.look")(() => act("accounts.look", {})),
    open: Effect.fn("ChittiMail.open")((input) => ask("messages.open", input, ChittiMailOpened)),
    act: Effect.fn("ChittiMail.act")((input) => act("messages.act", input)),
    readFile: Effect.fn("ChittiMail.readFile")((input) =>
      ask("messages.file", input, ChittiMailFilePart),
    ),
    createDraft: Effect.fn("ChittiMail.createDraft")((input) =>
      ask("drafts.create", { ...input, author: null }, ChittiMailDraft),
    ),
    saveDraft: Effect.fn("ChittiMail.saveDraft")((input) =>
      ask("drafts.save", input, ChittiMailDraft),
    ),
    deleteDraft: Effect.fn("ChittiMail.deleteDraft")((input) => act("drafts.delete", input)),
    attach: Effect.fn("ChittiMail.attach")((input) =>
      ask("drafts.attach", input, ChittiMailAttachResult),
    ),
    detach: Effect.fn("ChittiMail.detach")((input) => act("drafts.detach", input)),
    send: Effect.fn("ChittiMail.send")((input) => act("drafts.send", input)),
    find: Effect.fn("ChittiMail.find")((input) =>
      ask("messages.list", { ...input, forAgent: true }, ChittiMailPage),
    ),
    readAsAgent: Effect.fn("ChittiMail.readAsAgent")((input) =>
      ask("messages.open", { ...input, forAgent: true }, ChittiMailOpened),
    ),
    draftAsAgent: Effect.fn("ChittiMail.draftAsAgent")(function* ({ projectId, reason, ...input }) {
      // Without its author the draft is still good, so a failure here costs only the name.
      const agentId = yield* ChittiCore.agentIn(records, projectId).pipe(
        Effect.orElseSucceed(() => null),
      );
      return yield* ask(
        "drafts.create",
        { ...input, author: { agentId, reason } },
        ChittiMailDraft,
      );
    }),
  });
});

export const layer = Layer.effect(ChittiMail, make);
