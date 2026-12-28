/**
 * Who speaks next in a meeting room, what they are told, and when the agents must stop.
 */
import type { ChittiAgentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiRoomMessage, ChittiRoomPage } from "@t3tools/contracts/chittiRoom";
import * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

/** The most text one turn is given, well inside what every provider accepts. */
const CATCH_UP_MAX_LENGTH = 60_000;
const QUOTE_MAX_LENGTH = 12_000;

export interface RoomSpeaker {
  readonly id: ChittiAgentId;
  readonly name: string;
  readonly designation: string;
}

export interface RoomTurn {
  readonly agentId: ChittiAgentId;
  /** Someone named this agent, so it owes an answer. */
  readonly asked: boolean;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The members a message names with @, in the order it names them. `@all` names everyone. */
export function mentionedSpeakers(
  text: string,
  speakers: ReadonlyArray<RoomSpeaker>,
): ReadonlyArray<ChittiAgentId> {
  const byName = new Map<string, ReadonlyArray<ChittiAgentId>>();
  const everyone = speakers.map((speaker) => speaker.id);
  byName.set("all", everyone);
  byName.set("everyone", everyone);
  // People write "@Mira" for "Mira Chen", which is clear unless two members share it.
  const firstNames = Map.groupBy(speakers, (speaker) =>
    speaker.name.split(/\s+/)[0]!.toLowerCase(),
  );
  for (const [name, sharing] of firstNames) {
    if (sharing.length === 1) byName.set(name, [sharing[0]!.id]);
  }
  for (const speaker of speakers) byName.set(speaker.name.toLowerCase(), [speaker.id]);
  // Longest first, so "@Mira Chen" is not read as another member called "Mira".
  const names = [...byName.keys()].toSorted((left, right) => right.length - left.length);
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_.])@(${names.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
  );
  const found = new Set<ChittiAgentId>();
  for (const match of text.matchAll(pattern)) {
    for (const id of byName.get(match[1]!.toLowerCase()) ?? []) found.add(id);
  }
  return [...found];
}

/** Whether a reply is an agent saying it has nothing to add, which the room does not show. */
export const isPass = (reply: string) => /^\W*pass\W*$/i.test(reply);

/** A reply without the agent's own name in front, which some copy from how they are told of others. */
export function withoutOwnName(reply: string, name: string): string {
  const own = new RegExp(`^\\s*(\\*\\*)?${escapeRegExp(name)}(?:\\1:|:\\1)\\s*`, "iu");
  return reply.replace(own, "") || reply;
}

const quote = (text: string) =>
  (text.length > QUOTE_MAX_LENGTH ? `${text.slice(0, QUOTE_MAX_LENGTH)}\n(shortened)` : text)
    .split("\n")
    // Every line is marked, so nothing inside a message can pass for a message of its own.
    .map((line) => `> ${line}`)
    .join("\n");

/** What an agent is sent for its turn. */
export function turnPrompt(input: {
  readonly roomName: string;
  readonly speaker: RoomSpeaker;
  readonly speakers: ReadonlyArray<RoomSpeaker>;
  readonly asked: boolean;
  readonly unheard: ChittiRoomPage;
}): string {
  const { speaker, speakers, unheard } = input;
  const nameOf = (message: ChittiRoomMessage) =>
    message.kind === "user"
      ? "The person you work for"
      : (speakers.find((candidate) => candidate.id === message.agentId)?.name ?? "A past member");
  const described = (member: RoomSpeaker) =>
    member.designation === "" ? member.name : `${member.name}, ${member.designation}`;

  const said: Array<string> = [];
  let length = 0;
  for (const message of unheard.messages.toReversed()) {
    const entry = `${nameOf(message)}:\n${quote(message.text)}`;
    if (said.length > 0 && length + entry.length > CATCH_UP_MAX_LENGTH) break;
    said.unshift(entry);
    length += entry.length;
  }
  const leftOut = unheard.hasEarlier || said.length < unheard.messages.length;

  return [
    `You are ${described(speaker)}, in the meeting room "${input.roomName}" with the person you work for and:`,
    ...speakers
      .filter((member) => member.id !== speaker.id)
      .map((member) => `- ${described(member)}`),
    "",
    "- Your final message is posted to the room for everyone. Write it like a chat message: short, and only what is new. The room shows your name above it.",
    "- To get an answer from another agent, write @ and their name. Do it only when you need them.",
    input.asked
      ? "- You were named, so answer."
      : "- Answer what is asked of you or of everyone, even if another agent already answered. Only when it is not meant for you and you have nothing useful to add, reply with only the word PASS.",
    "",
    said.length === 0
      ? "Nothing was said since your last turn. The person asked the room to go on."
      : `Said since your last turn${leftOut ? " (the oldest part is left out)" : ""}:`,
    ...said.flatMap((entry) => ["", entry]),
  ].join("\n");
}

export interface RoomConversationHost {
  /** The room as it is now, or null when nobody can speak in it any more. */
  readonly read: Effect.Effect<{
    readonly speakers: ReadonlyArray<RoomSpeaker>;
    readonly replyLimit: number;
  } | null>;
  /** Announces and runs one agent's turn. Returns the reply it posted, or null for none. */
  readonly speak: (turn: RoomTurn) => Effect.Effect<string | null>;
  readonly limitReached: Effect.Effect<void>;
  readonly changed: Effect.Effect<void>;
}

/**
 * Agents speak one at a time, so each reads what the one before it said. They can call on each
 * other, but only the person's own message or `goOn` buys another `replyLimit` of replies.
 */
export function makeRoomConversation(host: RoomConversationHost, scope: Scope.Scope) {
  let queue: ReadonlyArray<RoomTurn> = [];
  let speaking: ChittiAgentId | null = null;
  let replies = 0;
  let running = false;

  const run = Effect.gen(function* () {
    while (true) {
      const room = yield* host.read;
      // From here to the next `yield*` nothing else runs, so no new turn can be missed.
      if (room === null) queue = [];
      const next = queue[0];
      if (room === null || next === undefined) {
        running = false;
        break;
      }
      if (!room.speakers.some((speaker) => speaker.id === next.agentId)) {
        queue = queue.slice(1);
        continue;
      }
      if (replies >= room.replyLimit) {
        yield* host.limitReached;
        if (replies < room.replyLimit) continue;
        running = false;
        break;
      }
      queue = queue.slice(1);
      speaking = next.agentId;
      const reply = yield* host.speak(next);
      speaking = null;
      if (reply === null) continue;
      replies += 1;
      const named = mentionedSpeakers(reply, room.speakers).filter((id) => id !== next.agentId);
      const waiting = queue.filter((turn) => !named.includes(turn.agentId));
      queue = [...waiting, ...named.map((agentId) => ({ agentId, asked: true }))];
    }
    yield* host.changed;
  }).pipe(
    Effect.onError(() =>
      Effect.sync(() => {
        queue = [];
        speaking = null;
        running = false;
      }),
    ),
  );

  const start = Effect.suspend(() => {
    replies = 0;
    if (running) return host.changed;
    running = true;
    return run.pipe(Effect.forkIn(scope), Effect.asVoid);
  });

  return {
    live: () => ({
      speaking,
      waiting: running ? queue.map((turn) => turn.agentId) : [],
    }),
    /** The person spoke. Their newest message decides who answers. */
    heardPerson: (text: string, speakers: ReadonlyArray<RoomSpeaker>) =>
      Effect.suspend(() => {
        const named = mentionedSpeakers(text, speakers);
        queue =
          named.length > 0
            ? named.map((agentId) => ({ agentId, asked: true }))
            : speakers.map((speaker) => ({ agentId: speaker.id, asked: false }));
        return start;
      }),
    /** Lets the agents continue where the limit stopped them, or gives everyone a turn. */
    goOn: (speakers: ReadonlyArray<RoomSpeaker>) =>
      Effect.suspend(() => {
        if (running) return Effect.void;
        if (queue.length === 0) {
          queue = speakers.map((speaker) => ({ agentId: speaker.id, asked: false }));
        }
        return start;
      }),
    clear: () => {
      queue = [];
    },
  };
}
