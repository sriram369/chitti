import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import { CHITTI_ROOM_MESSAGE_MAX_LENGTH, type ChittiRoom } from "@t3tools/contracts/chittiRoom";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useGT, useMessages } from "gt-react";
import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { cn } from "~/lib/utils";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { ComposerSurface } from "../chat/ComposerSurface";
import { toastManager } from "../ui/toast";
import { mentionBeforeCaret } from "./room.logic";
import { setRoomDraft, useRoomDraftStore } from "./roomDraftStore";

const ACTION_CLASS =
  "flex size-8 shrink-0 items-center justify-center rounded-full bg-message-action text-message-action-foreground shadow-xs transition-all duration-150 enabled:cursor-pointer enabled:shadow-message-action/24 enabled:inset-shadow-control-highlight hover:bg-message-action-hover active:shadow-none active:inset-shadow-control-pressed disabled:pointer-events-none disabled:bg-foreground/12 disabled:text-muted-foreground disabled:shadow-none";

export function RoomComposer({
  environmentId,
  room,
  agents,
  onStop,
}: {
  readonly environmentId: EnvironmentId;
  readonly room: ChittiRoom;
  readonly agents: ReadonlyArray<ChittiAgent>;
  readonly onStop: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const listId = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const send = useAtomCommand(serverEnvironment.sendToChittiRoom, { reportFailure: false });
  const text = useRoomDraftStore((drafts) => drafts[room.id] ?? "");
  const [sending, setSending] = useState(false);
  const [caret, setCaret] = useState(0);
  const [highlighted, setHighlighted] = useState(0);
  /** Where the person closed the list with Escape, so it stays closed for that name. */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const mention = mentionBeforeCaret(text, caret);
  const named =
    mention === null || mention.start === dismissedAt
      ? []
      : agents.filter((agent) =>
          agent.name
            .toLowerCase()
            .split(/\s+/)
            .some((word) => word.startsWith(mention.query.toLowerCase())),
        );
  const choice = named[Math.min(highlighted, named.length - 1)];
  const busy = room.speaking !== null || room.waiting.length > 0;
  const message = text.trim();

  const pick = (agent: ChittiAgent) => {
    if (mention === null) return;
    const before = `${text.slice(0, mention.start)}@${agent.name} `;
    flushSync(() => {
      setRoomDraft(room.id, before + text.slice(caret).trimStart());
      setCaret(before.length);
    });
    fieldRef.current?.focus();
    fieldRef.current?.setSelectionRange(before.length, before.length);
  };

  const submit = async () => {
    if (sending || message === "") return;
    setSending(true);
    setRoomDraft(room.id, "");
    const result = await send({ environmentId, input: { id: room.id, text: message } });
    setSending(false);
    if (result._tag === "Success") return;
    // Put the words back unless the person has already started on new ones.
    if (!useRoomDraftStore.getState()[room.id]) setRoomDraft(room.id, text);
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({
      type: "error",
      title: gt`The message could not be sent`,
      ...(description === null ? {} : { description }),
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (choice !== undefined) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setHighlighted((named.indexOf(choice) + step + named.length) % named.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(choice);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissedAt(mention?.start ?? null);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      if (!event.repeat) void submit();
    }
  };

  return (
    <div className="chat-composer-lane shrink-0 pt-1.5 pb-4 sm:pt-2 sm:pb-5">
      <ComposerSurface.Shell>
        {named.length === 0 ? null : (
          <ul
            id={listId}
            role="listbox"
            aria-label={gt`Agents in this room`}
            className="dropdown-glass absolute bottom-full left-0 z-20 mb-2 flex w-72 max-w-full flex-col rounded-xl p-1 shadow-lg"
          >
            {named.map((agent) => (
              <li
                key={agent.id}
                id={`${listId}-${agent.id}`}
                role="option"
                aria-selected={agent === choice}
                // Keeps the caret in the text while the person clicks.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setHighlighted(named.indexOf(agent))}
                onClick={() => pick(agent)}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm",
                  agent === choice && "bg-accent",
                )}
              >
                <AgentAvatar avatar={agent.avatar} size="xs" />
                <span className="truncate font-medium" dir="auto">
                  {agent.name}
                </span>
                <span className="min-w-0 truncate text-muted-foreground text-xs" dir="auto">
                  {agent.designation}
                </span>
              </li>
            ))}
          </ul>
        )}
        <ComposerSurface.Host>
          <form
            className="relative z-10 flex items-end gap-2 p-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <textarea
              ref={fieldRef}
              autoFocus
              dir="auto"
              rows={1}
              maxLength={CHITTI_ROOM_MESSAGE_MAX_LENGTH}
              className="field-sizing-content max-h-64 min-h-8 w-full min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-base/5 text-foreground outline-none wrap-anywhere placeholder:text-muted-foreground/70 sm:text-sm/5"
              aria-label={gt`Message ${{ name: room.name }}`}
              placeholder={gt`Message everyone, or @ one agent`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={named.length > 0}
              aria-controls={listId}
              aria-activedescendant={choice === undefined ? undefined : `${listId}-${choice.id}`}
              value={text}
              onChange={(event) => {
                setRoomDraft(room.id, event.target.value);
                setHighlighted(0);
                setDismissedAt(null);
              }}
              onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
            />
            {busy && message === "" ? (
              <button
                type="button"
                className={ACTION_CLASS}
                aria-label={gt`Stop the agents`}
                onClick={onStop}
              >
                <SquareIcon aria-hidden className="size-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                className={ACTION_CLASS}
                aria-label={gt`Send message`}
                disabled={sending || message === ""}
              >
                <ArrowUpIcon aria-hidden className="size-4" />
              </button>
            )}
          </form>
        </ComposerSurface.Host>
      </ComposerSurface.Shell>
    </div>
  );
}
