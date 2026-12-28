import { useAtomValue } from "@effect/atom-react";
import type { ChittiMailFileId, ChittiMailMessageId } from "@t3tools/contracts/baseSchemas";
import {
  CHITTI_MAIL_FILE_PART_BYTES,
  CHITTI_MAIL_FILES_MAX_BYTES,
  type ChittiMailAccount,
  type ChittiMailAction,
  type ChittiMailDraft,
  type ChittiMailDraftCreateInput,
  type ChittiMailFile,
} from "@t3tools/contracts/chittiMail";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import { requestConfirmDialog } from "~/confirmDialog";
import { base64Bytes } from "~/lib/base64";
import { downloadFile } from "~/lib/downloadTextFile";
import { useMailDrafts } from "~/state/chittiMail";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { toastManager } from "../ui/toast";
import { isBlankDraft } from "./email.logic";
import { emailSearchFromUrl } from "./emailSearch";
import { addOutgoing, openEmailDialog, useEmailStore } from "./emailStore";
import { providerOf } from "./mailProviders";

function partInBase64(part: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      // The answer is a data address, and what comes after the comma is the content.
      resolve(String(reader.result).split(",")[1] ?? "");
    });
    reader.addEventListener("error", () =>
      reject(reader.error ?? new Error("The file could not be read.")),
    );
    reader.readAsDataURL(part);
  });
}

export function useEmailActions() {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const { data, drafts } = useMailDrafts();
  const quiet = { reportFailure: false };
  const look = useAtomCommand(serverEnvironment.chittiMailLook, quiet);
  const updateAccount = useAtomCommand(serverEnvironment.chittiMailUpdateAccount, quiet);
  const disconnect = useAtomCommand(serverEnvironment.chittiMailDisconnect, quiet);
  const act = useAtomCommand(serverEnvironment.chittiMailAct, quiet);
  const readFile = useAtomCommand(serverEnvironment.chittiMailReadFile, quiet);
  const createDraft = useAtomCommand(serverEnvironment.chittiMailCreateDraft, quiet);
  const deleteDraft = useAtomCommand(serverEnvironment.chittiMailDeleteDraft, quiet);
  const attach = useAtomCommand(serverEnvironment.chittiMailAttach, quiet);
  const detach = useAtomCommand(serverEnvironment.chittiMailDetach, quiet);
  const send = useAtomCommand(serverEnvironment.chittiMailSend, quiet);

  /** Tells the person when it failed. The value is null then. */
  const settled = <A, E>(result: AtomCommandResult<A, E>, title: string) => {
    if (result._tag === "Success") return { value: result.value };
    const description = thrownErrorMessage(squashAtomCommandFailure(result), m);
    toastManager.add({ type: "error", title, ...(description === null ? {} : { description }) });
    return null;
  };

  if (environmentId === null) return null;
  return {
    look: async () => {
      settled(await look({ environmentId, input: {} }), gt`Could not look for new email`);
    },
    /** Returns whether it was done. */
    act: async (id: ChittiMailMessageId, action: ChittiMailAction) => {
      const result = await act({ environmentId, input: { id, action } });
      return settled(result, gt`Your mailbox did not change`) !== null;
    },
    /** Starts a draft and opens it. */
    write: async (input: ChittiMailDraftCreateInput) => {
      const plain = input.about === null && Object.keys(input.fields).length === 0;
      const blank = plain ? drafts.find(isBlankDraft) : undefined;
      let id = blank?.id;
      if (id === undefined) {
        const done = settled(
          await createDraft({ environmentId, input }),
          gt`Could not start the email`,
        );
        if (done === null) return;
        useEmailStore.setState({ started: done.value });
        id = done.value.id;
      }
      void navigate({
        to: "/email",
        search: (search) => ({ ...emailSearchFromUrl(search), compose: id }),
      });
    },
    deleteDraft: async (draft: ChittiMailDraft) => {
      if (!isBlankDraft(draft)) {
        const confirmed = await requestConfirmDialog(
          gt`Delete this draft? This cannot be undone.`,
          { variant: "destructive" },
        );
        if (confirmed !== true) return;
      }
      settled(
        await deleteDraft({ environmentId, input: { id: draft.id } }),
        gt`Could not delete the draft`,
      );
    },
    attach: async (draft: ChittiMailDraft, files: ReadonlyArray<File>) => {
      const used = [...draft.files, ...files].reduce((sum, { size }) => sum + size, 0);
      if (used > CHITTI_MAIL_FILES_MAX_BYTES) {
        toastManager.add({
          type: "error",
          title: gt`Too large for an email`,
          description: gt`The files of an email can be at most 18 MB together.`,
        });
        return;
      }
      for (const file of files) {
        const failed = gt`Could not attach ${{ name: file.name }}`;
        let fileId: ChittiMailFileId | null = null;
        let offset = 0;
        do {
          const part = file.slice(offset, offset + CHITTI_MAIL_FILE_PART_BYTES);
          offset += CHITTI_MAIL_FILE_PART_BYTES;
          let content: string;
          try {
            content = await partInBase64(part);
          } catch {
            toastManager.add({ type: "error", title: failed });
            return;
          }
          const result = await attach({
            environmentId,
            input: {
              id: draft.id,
              fileId,
              name: file.name,
              mime: file.type,
              data: content,
              last: offset >= file.size,
            },
          });
          const done: { readonly value: { readonly fileId: ChittiMailFileId } } | null = settled(
            result,
            failed,
          );
          if (done === null) return;
          fileId = done.value.fileId;
        } while (offset < file.size);
      }
    },
    detach: async (draft: ChittiMailDraft, file: ChittiMailDraft["files"][number]) => {
      settled(
        await detach({ environmentId, input: { id: draft.id, fileId: file.id } }),
        gt`Could not remove ${{ name: file.name }}`,
      );
    },
    /** Returns why it cannot be sent, or null once it is on its way. */
    send: async (draft: ChittiMailDraft, to: string) => {
      const result = await send({ environmentId, input: { id: draft.id } });
      if (result._tag === "Success") {
        addOutgoing({ id: draft.id, to, before: data });
        return null;
      }
      return (
        thrownErrorMessage(squashAtomCommandFailure(result), m) ??
        gt`This email could not be sent. Try again.`
      );
    },
    download: async (id: ChittiMailMessageId, file: ChittiMailFile) => {
      const parts: Array<Uint8Array<ArrayBuffer>> = [];
      let offset = 0;
      let size: number;
      do {
        const done = settled(
          await readFile({ environmentId, input: { id, index: file.index, offset } }),
          gt`Could not download ${{ name: file.name }}`,
        );
        if (done === null) return;
        const part = base64Bytes(done.value.data);
        size = done.value.size;
        offset += part.length;
        parts.push(part);
        if (part.length === 0) break;
      } while (offset < size);
      // Its own type would let the browser show a page from a stranger instead of saving it.
      downloadFile(file.name, new Blob(parts, { type: "application/octet-stream" }));
    },
    changeAccount: async (
      { id, email }: ChittiMailAccount,
      changes: { readonly name?: string; readonly agentsMayRead?: boolean },
    ) => {
      settled(
        await updateAccount({ environmentId, input: { id, ...changes } }),
        gt`Could not change ${{ name: email }}`,
      );
    },
    disconnect: async (account: ChittiMailAccount) => {
      const { id, email } = account;
      const confirmed = await requestConfirmDialog(
        gt`Disconnect ${{ name: email }}? Chitti forgets its password, its emails and its drafts. The mailbox itself keeps everything.`,
        { variant: "destructive" },
      );
      if (confirmed !== true) return;
      const done = settled(
        await disconnect({ environmentId, input: { id } }),
        gt`Could not disconnect ${{ name: email }}`,
      );
      const provider = providerOf(account);
      if (done !== null && provider !== undefined) {
        openEmailDialog({ kind: "disconnected", provider });
      }
    },
  };
}
