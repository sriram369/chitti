import { useAtomSubscribe, useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useNavigate, useSearch } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT } from "gt-react";
import { useEffect, useRef } from "react";

import { useMailDrafts } from "~/state/chittiMail";
import { primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { toastManager } from "../ui/toast";
import { removeOutgoing, useEmailStore } from "./emailStore";

/** Says how sending went, wherever the person is in the app by then. */
export function EmailOutbox() {
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return environmentId === null ? null : <Outbox environmentId={environmentId} />;
}

function Outbox({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const navigate = useNavigate();
  const openDraft = useSearch({ strict: false, select: (search) => search.compose });
  const { data } = useMailDrafts();
  const outgoing = useEmailStore((state) => state.outgoing);

  const shownNotice = useRef<unknown>(null);

  useAtomSubscribe(
    serverEnvironment.chittiMailNoticesLive({ environmentId, input: {} }),
    (notice) => {
      // A new connection repeats the newest one.
      if (AsyncResult.isSuccess(notice) && notice.value !== shownNotice.current) {
        shownNotice.current = notice.value;
        toastManager.add({ type: "warning", title: notice.value.message });
      }
    },
  );

  // oxlint-disable-next-line chitti/no-unreasoned-state-sync -- How sending went arrives from the server, long after the press of Send returned.
  useEffect(() => {
    if (data === null) return;
    for (const { id, to, before } of outgoing) {
      const draft = data.drafts.find((candidate) => candidate.id === id);
      if (draft === undefined) {
        removeOutgoing(id);
        toastManager.add({ type: "success", title: gt`Email sent`, description: to });
      } else if (draft.status !== "sending" && data !== before) {
        removeOutgoing(id);
        // The draft says it itself while it is open.
        if (openDraft === id) continue;
        toastManager.add({
          type: "error",
          title: gt`Your email was not sent`,
          description: draft.problem,
          actionProps: {
            children: gt`Open`,
            onClick: () => void navigate({ to: "/email", search: { view: "drafts", compose: id } }),
          },
        });
      }
    }
  }, [data, gt, navigate, openDraft, outgoing]);
  return null;
}
