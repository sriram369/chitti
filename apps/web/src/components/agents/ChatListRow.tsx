import { T, useGT } from "gt-react";
import { EllipsisIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { contextMenuSourceOf } from "~/contextMenuSource";
import { cn } from "~/lib/utils";
import { readLocalApi } from "~/localApi";
import { Button } from "../ui/button";

/** One chat in the sidebar: an agent's or a meeting room's. */
export function ChatListRow({
  face,
  name,
  caption,
  time,
  preview,
  selected,
  unread,
  editLabel,
  onOpen,
  onEdit,
  onArchive,
}: {
  readonly face: ReactNode;
  readonly name: string;
  readonly caption: ReactNode;
  readonly time: string | null;
  readonly preview: ReactNode;
  readonly selected: boolean;
  readonly unread: boolean;
  readonly editLabel: string;
  readonly onOpen: () => void;
  readonly onEdit: () => void;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  const showMenu = async (position: { x: number; y: number }, event: MouseEvent) => {
    const action = await readLocalApi()?.contextMenu.show(
      [
        { id: "edit", label: editLabel, icon: "pencil" },
        { id: "archive", label: gt`Archive`, icon: "archive", separatorBefore: true },
      ],
      position,
      contextMenuSourceOf(event),
    );
    if (action === "edit") onEdit();
    if (action === "archive") onArchive();
  };

  return (
    <li
      className="group/chat relative"
      onContextMenu={(event) => {
        event.preventDefault();
        void showMenu({ x: event.clientX, y: event.clientY }, event);
      }}
    >
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        onClick={onOpen}
        className={cn(
          "flex h-15.5 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected ? "bg-sidebar-row-active shadow-xs" : "hover:bg-sidebar-row-hover",
        )}
      >
        {face}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="max-w-3/5 shrink-0 truncate font-semibold text-sm" dir="auto">
              {name}
            </span>
            <span
              className="min-w-0 truncate rounded-md bg-sidebar-control-surface px-1.5 text-2xs text-sidebar-muted-foreground leading-4"
              dir="auto"
            >
              {caption}
            </span>
            {time === null ? null : (
              <span className="ml-auto shrink-0 text-2xs text-sidebar-muted-foreground tabular-nums group-focus-within/chat:invisible group-hover/chat:invisible">
                {time}
              </span>
            )}
          </span>
          <span className="flex min-w-0 items-center gap-2 text-sidebar-muted-foreground text-xs">
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {preview}
            </span>
            {unread ? (
              <span className="size-2 shrink-0 rounded-full bg-foreground">
                <span className="sr-only">
                  <T>New reply</T>
                </span>
              </span>
            ) : null}
          </span>
        </span>
      </button>
      <div className="absolute top-1.5 right-1.5 opacity-0 focus-within:opacity-100 group-hover/chat:opacity-100 pointer-coarse:hidden">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Actions for ${{ name }}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            void showMenu({ x: box.left, y: box.bottom + 4 }, event);
          }}
        >
          <EllipsisIcon />
        </Button>
      </div>
    </li>
  );
}

export function ChatList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <ul aria-label={label} className="flex flex-col gap-0.5">
      {children}
    </ul>
  );
}
