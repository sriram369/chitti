import { type DesktopUpdateState, DesktopUpdateStateSchema } from "@t3tools/contracts/ipc";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";

import { APP_VERSION } from "~/branding";
import { getDesktopUpdateDownloadedVersion } from "../desktopUpdate.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { SidebarUpdateReleaseNotes } from "./SidebarUpdateReleaseNotes";

const WHATS_NEW_KEY = "chitti:whats-new:v1";
const decodeUpdate = Schema.decodeUnknownOption(Schema.fromJsonString(DesktopUpdateStateSchema));

/** Keeps an update's notes over the restart that installs it. */
export function saveWhatsNew(update: DesktopUpdateState | null): void {
  if (update === null || update.releaseNotes.length === 0) return;
  try {
    window.localStorage.setItem(WHATS_NEW_KEY, JSON.stringify(update));
  } catch {}
}

function readWhatsNew(): DesktopUpdateState | null {
  try {
    return Option.getOrNull(
      Option.filter(
        decodeUpdate(window.localStorage.getItem(WHATS_NEW_KEY)),
        (update) => getDesktopUpdateDownloadedVersion(update) === APP_VERSION,
      ),
    );
  } catch {
    return null;
  }
}

function forgetWhatsNew(): void {
  try {
    window.localStorage.removeItem(WHATS_NEW_KEY);
  } catch {}
}

/** Opens once, the first time an updated app starts. */
export function WhatsNewDialog() {
  const gt = useGT();
  const doneRef = useRef<HTMLButtonElement>(null);
  const [update] = useState(readWhatsNew);
  const [open, setOpen] = useState(update !== null);
  if (update === null) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) forgetWhatsNew();
      }}
    >
      <DialogPopup className="sm:max-w-md" initialFocus={doneRef}>
        <DialogHeader>
          <DialogTitle>{gt`What's new in Chitti ${{ version: APP_VERSION }}`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <SidebarUpdateReleaseNotes
            embedded
            heading={false}
            shell={window.desktopBridge}
            state={update}
          />
        </DialogPanel>
        <DialogFooter>
          <DialogClose ref={doneRef} render={<Button />}>
            <T>Done</T>
          </DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
