import type { ChittiAgentId, EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import {
  CHITTI_ROOM_MEMBERS_MAX,
  CHITTI_ROOM_MEMBERS_MIN,
  CHITTI_ROOM_NAME_MAX_LENGTH,
  CHITTI_ROOM_REPLY_LIMIT_MAX,
  type ChittiRoom,
} from "@t3tools/contracts/chittiRoom";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import { type FormEvent, useState } from "react";

import { useChittiAgents } from "~/state/chittiAgents";
import { useChittiRooms } from "~/state/chittiRooms";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { AgentAvatar } from "../agents/AgentAvatar";
import { openCreateAgent } from "../agents/agentDialogStore";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Spinner } from "../ui/spinner";
import { closeRoomDialog, useRoomDialogStore } from "./roomDialogStore";

/** Mounted once by the app shell; the sidebar and the room's header open it through the store. */
export function RoomDialogHost() {
  const dialog = useRoomDialogStore((state) => state.dialog);
  const { environmentId, active, all } = useChittiAgents();
  const rooms = useChittiRooms();
  const editing =
    dialog?.kind === "edit" ? (rooms.all?.find((room) => room.id === dialog.roomId) ?? null) : null;
  const open =
    environmentId !== null && all !== null && (dialog?.kind === "create" || editing !== null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeRoomDialog();
      }}
    >
      <DialogPopup>
        {environmentId === null ? null : editing === null &&
          active.length < CHITTI_ROOM_MEMBERS_MIN ? (
          <NotEnoughAgents />
        ) : (
          <RoomForm
            key={editing?.id ?? "new"}
            environmentId={environmentId}
            agents={active}
            room={editing}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function NotEnoughAgents() {
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>New meeting room</T>
        </DialogTitle>
        <DialogDescription>
          <T>A meeting room needs at least two agents. Create another agent first.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" onClick={closeRoomDialog}>
          <T>Cancel</T>
        </Button>
        <Button
          variant="accent"
          onClick={() => {
            closeRoomDialog();
            openCreateAgent();
          }}
        >
          <T>New agent</T>
        </Button>
      </DialogFooter>
    </>
  );
}

/** Enough for each agent to answer once and once more to each other. */
const suggestedReplyLimit = (members: number) =>
  Math.min(CHITTI_ROOM_REPLY_LIMIT_MAX, Math.max(members, CHITTI_ROOM_MEMBERS_MIN) * 2);

function RoomForm({
  environmentId,
  agents,
  room,
}: {
  readonly environmentId: EnvironmentId;
  readonly agents: ReadonlyArray<ChittiAgent>;
  /** The room to change, or null to make one. */
  readonly room: ChittiRoom | null;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const quiet = { reportFailure: false };
  const createRoom = useAtomCommand(serverEnvironment.createChittiRoom, quiet);
  const updateRoom = useAtomCommand(serverEnvironment.updateChittiRoom, quiet);
  const [name, setName] = useState(room?.name ?? "");
  const [picked, setPicked] = useState<ReadonlyArray<ChittiAgentId>>(() =>
    (room?.members ?? [])
      .map((member) => member.agentId)
      .filter((id) => agents.some((agent) => agent.id === id)),
  );
  const [chosenLimit, setChosenLimit] = useState<number | null>(room?.replyLimit ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const replyLimit = chosenLimit ?? suggestedReplyLimit(picked.length);
  const full = picked.length >= CHITTI_ROOM_MEMBERS_MAX;
  const complete = name.trim().length > 0 && picked.length >= CHITTI_ROOM_MEMBERS_MIN;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !complete) return;
    setSaving(true);
    setError(null);
    const input = { name: name.trim(), agentIds: picked, replyLimit };
    const result =
      room === null
        ? await createRoom({ environmentId, input })
        : await updateRoom({ environmentId, input: { id: room.id, ...input } });
    setSaving(false);
    if (result._tag === "Failure") {
      setError(
        thrownErrorMessage(squashAtomCommandFailure(result), m) ??
          gt`The meeting room could not be saved. Try again.`,
      );
      return;
    }
    closeRoomDialog();
    if (room === null) {
      void navigate({ to: "/rooms/$roomId", params: { roomId: result.value.id } });
    }
  };

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>{room === null ? <T>New meeting room</T> : room.name}</DialogTitle>
        <DialogDescription>
          <T>Everyone in the room reads the same chat and answers in turn.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-2">
          <Label htmlFor="room-name">
            <T>Name</T>
          </Label>
          <Input
            id="room-name"
            autoComplete="off"
            maxLength={CHITTI_ROOM_NAME_MAX_LENGTH}
            placeholder={gt({ context: "example of a name for a meeting" })`Launch planning`}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span id="room-agents" className="text-sm/4 font-medium">
            <T>Agents</T>
          </span>
          <ul
            aria-labelledby="room-agents"
            className="-mx-2 flex max-h-72 flex-col overflow-y-auto"
          >
            {agents.map((agent) => {
              const checked = picked.includes(agent.id);
              return (
                <li key={agent.id}>
                  <label className="flex h-12 cursor-pointer items-center gap-3 rounded-xl px-2 font-medium hover:bg-accent has-data-disabled:cursor-default">
                    <AgentAvatar avatar={agent.avatar} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm/4" dir="auto">
                        {agent.name}
                      </span>
                      <span
                        className="truncate font-normal text-muted-foreground text-xs"
                        dir="auto"
                      >
                        {agent.designation}
                      </span>
                    </span>
                    <Checkbox
                      checked={checked}
                      disabled={full && !checked}
                      onCheckedChange={(next) =>
                        setPicked(
                          next ? [...picked, agent.id] : picked.filter((id) => id !== agent.id),
                        )
                      }
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          {full ? (
            <p className="text-muted-foreground text-xs">
              <T>
                A room holds up to <Var>{CHITTI_ROOM_MEMBERS_MAX}</Var> agents.
              </T>
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-between gap-6">
          <div className="flex min-w-0 flex-col gap-1">
            <Label htmlFor="room-reply-limit">
              <T>Pause after</T>
            </Label>
            <p className="text-muted-foreground text-xs">
              <T>Agents can answer each other. After this many replies they wait for you.</T>
            </p>
          </div>
          <NumberField
            id="room-reply-limit"
            className="w-32 shrink-0"
            min={1}
            max={CHITTI_ROOM_REPLY_LIMIT_MAX}
            step={1}
            format={{ maximumFractionDigits: 0 }}
            value={replyLimit}
            onValueChange={setChosenLimit}
          >
            <NumberFieldGroup>
              <NumberFieldDecrement aria-label={gt`Fewer replies`} />
              <NumberFieldInput />
              <NumberFieldIncrement aria-label={gt`More replies`} />
            </NumberFieldGroup>
          </NumberField>
        </div>
        {error === null ? null : (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button variant="ghost" onClick={closeRoomDialog}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" variant="accent" disabled={saving || !complete}>
          {saving ? <Spinner /> : null}
          {room === null ? <T>Create room</T> : <T>Save changes</T>}
        </Button>
      </DialogFooter>
    </form>
  );
}
