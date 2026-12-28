import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { loopbackSignIn } from "@t3tools/shared/oauthCallback";
import { getMessages, T, useGT } from "gt-react";
import { CheckIcon, ChevronRightIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { ensureLocalApi } from "../../localApi";
import { formatEnvironmentQueryError } from "../../state/query";
import { readProviderAuthCallbackMode } from "../settings/providerSignInRouting";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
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
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";

interface McpSignInFlow<E> {
  readonly environmentId: EnvironmentId;
  readonly server: string;
  /** The page to approve on; null when it turned out to be signed in already. */
  readonly start: () => Promise<
    AtomCommandResult<
      { readonly authorizationUrl: string | null; readonly catchesReturn: boolean },
      E
    >
  >;
  /** Without an address, waits for the browser to come back to the environment by itself. */
  readonly complete: (input: {
    readonly callbackUrl?: string;
  }) => Promise<AtomCommandResult<unknown, E>>;
  readonly cancel: (authorizationUrl: string) => Promise<unknown>;
}

type SignIn =
  | { readonly phase: "starting" }
  | {
      readonly phase: "open";
      readonly url: string;
      /** Chitti hears from the browser itself; otherwise the address has to be pasted. */
      readonly waiting: boolean;
      /** The browser refused to open the page, which a press on a button gets past. */
      readonly blocked: boolean;
      readonly finishing: boolean;
      readonly problem: string | null;
    }
  | { readonly phase: "failed"; readonly message: string };

const cancelReceiving = (url: string) =>
  void window.desktopBridge?.cancelProviderAuthCallback(url).catch(() => undefined);

/**
 * Signs in to an MCP server: opens its page in the browser and finishes when the person approves
 * there. Only a browser that can't reach the environment or this app needs the address pasted.
 * Callers decide who signs in, the agent or Chitti.
 */
export function useMcpSignInDialog<E>(options: McpSignInFlow<E> | null) {
  const gt = useGT();
  const formId = useId();
  const { copyToClipboard, isCopied } = useCopyToClipboard();
  const [signIn, setSignIn] = useState<SignIn | null>(null);
  const [callbackUrl, setCallbackUrl] = useState("");
  // Counts attempts, so a result that lands after a close or a restart changes nothing.
  const attempt = useRef(0);
  // The environment keeps the start it finished last, so starts take turns and the newest wins.
  const lastStart = useRef<Promise<unknown>>(Promise.resolve());
  // A second thread may report the same failure while the browser is open.
  const [active, setActive] = useState<typeof options>(null);

  const close = () => {
    attempt.current += 1;
    setSignIn(null);
    setActive(null);
  };
  const cancel = () => {
    if (signIn?.phase === "open") {
      cancelReceiving(signIn.url);
      void active?.cancel(signIn.url);
    }
    close();
  };
  const done = (server: string) => {
    close();
    void window.desktopBridge?.revealWindow().catch(() => undefined);
    toastManager.add({ type: "success", title: gt`Signed in to ${{ server }}` });
  };
  const failed = async (result: Extract<AtomCommandResult<unknown, E>, { _tag: "Failure" }>) =>
    formatEnvironmentQueryError(result.cause, await getMessages());

  const openPage = async (url: string) => {
    const blocked = await ensureLocalApi()
      .shell.openExternal(url)
      .then(
        () => false,
        () => true,
      );
    setSignIn((now) => (now?.phase === "open" && now.url === url ? { ...now, blocked } : now));
  };

  const begin = async () => {
    const flow = active ?? options;
    if (!flow) return;
    const current = ++attempt.current;
    const stale = () => current !== attempt.current;
    setActive(flow);
    setSignIn({ phase: "starting" });
    setCallbackUrl("");
    const starting = lastStart.current.then(flow.start);
    lastStart.current = starting.catch(() => undefined);
    const started = await starting;
    if (started._tag === "Failure") {
      const message = await failed(started);
      if (!stale()) setSignIn({ phase: "failed", message });
      return;
    }
    const { authorizationUrl: url, catchesReturn } = started.value;
    if (stale()) {
      if (url !== null) void flow.cancel(url);
      return;
    }
    if (url === null) {
      done(flow.server);
      return;
    }
    const receive = window.desktopBridge?.receiveProviderAuthCallback;
    const here = readProviderAuthCallbackMode(flow.environmentId) === "server";
    const receiver =
      here || receive === undefined || loopbackSignIn(url) === undefined ? undefined : receive;
    const waiting = (here && catchesReturn) || receiver !== undefined;
    const open = {
      phase: "open",
      url,
      waiting,
      blocked: false,
      finishing: false,
      problem: null,
    } as const;
    setSignIn(open);

    let returned: string | undefined;
    if (receiver === undefined) {
      void openPage(url);
      if (!waiting) return;
    } else {
      try {
        returned = await receiver(url);
      } catch {
        // Its port is taken here: the address can still be pasted.
        if (!stale()) setSignIn({ ...open, waiting: false });
        return;
      }
      if (stale()) return;
    }
    const result = await flow.complete(returned === undefined ? {} : { callbackUrl: returned });
    if (stale()) return;
    if (result._tag === "Success") {
      done(flow.server);
      return;
    }
    const message = await failed(result);
    if (!stale()) setSignIn({ phase: "failed", message });
  };

  const finish = async () => {
    if (!active || signIn?.phase !== "open" || callbackUrl.trim().length === 0) return;
    const current = attempt.current;
    setSignIn({ ...signIn, finishing: true, problem: null });
    const result = await active.complete({ callbackUrl: callbackUrl.trim() });
    if (current !== attempt.current) return;
    if (result._tag === "Success") {
      cancelReceiving(signIn.url);
      done(active.server);
      return;
    }
    const problem = await failed(result);
    if (current === attempt.current) setSignIn({ ...signIn, finishing: false, problem });
  };

  const open = signIn?.phase === "open" ? signIn : null;
  const pasteForm = open && (
    <form
      id={formId}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void finish();
      }}
    >
      <label className="grid gap-1.5 text-sm">
        <T>Address of the page your browser opened</T>
        <Input
          // Browsers can hide `http://`, which the environment adds back.
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={callbackUrl}
          maxLength={16_384}
          disabled={open.finishing}
          onChange={(event) => setCallbackUrl(event.target.value)}
        />
      </label>
      {open.problem !== null ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {open.problem}
        </p>
      ) : null}
    </form>
  );
  const finishButton = open && (
    <Button
      type="submit"
      form={formId}
      variant={open.waiting ? "outline" : "default"}
      size={open.waiting ? "sm" : "default"}
      disabled={open.finishing || callbackUrl.trim().length === 0}
    >
      <T>Finish sign-in</T>
    </Button>
  );
  const pageButtons = open && (
    <div className="flex flex-wrap gap-2">
      <Button
        variant={open.blocked && open.waiting ? "default" : "outline"}
        size="sm"
        onClick={() => void openPage(open.url)}
      >
        <ExternalLinkIcon aria-hidden />
        {open.blocked ? <T>Open the page</T> : <T>Open the page again</T>}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => copyToClipboard(open.url)}>
        {isCopied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        <T>Copy link</T>
      </Button>
    </div>
  );

  const dialog = active && (
    <Dialog
      open={signIn !== null}
      onOpenChange={(next) => {
        if (!next) cancel();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{gt`Sign in to ${{ server: active.server }}`}</DialogTitle>
          <DialogDescription>
            {open?.waiting === false ? (
              <T>
                Approve access in your browser. It then opens a page that may not load: copy that
                page's address and paste it here.
              </T>
            ) : (
              <T>Approve access in your browser. Chitti finishes by itself.</T>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            {open?.blocked ? (
              <p role="alert" className="text-sm">
                <T>Your browser didn't open the page by itself.</T>
              </p>
            ) : signIn?.phase === "starting" || open?.waiting ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Spinner size="sm" aria-hidden />
                {signIn?.phase === "starting" ? (
                  <T>Starting the sign-in…</T>
                ) : (
                  <T>Waiting for your browser…</T>
                )}
              </p>
            ) : null}
            {open?.blocked && open.waiting ? (
              pageButtons
            ) : open?.waiting ? (
              <Collapsible>
                <CollapsibleTrigger className="group flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none"
                  />
                  <T>Having trouble?</T>
                </CollapsibleTrigger>
                <CollapsiblePanel>
                  <div className="grid gap-4 pt-3">
                    {pageButtons}
                    <p className="text-sm text-muted-foreground">
                      <T>
                        If your browser ends on a page that doesn't load, paste that page's address.
                      </T>
                    </p>
                    {pasteForm}
                    <div>{finishButton}</div>
                  </div>
                </CollapsiblePanel>
              </Collapsible>
            ) : open ? (
              <>
                {pageButtons}
                {pasteForm}
              </>
            ) : null}
            {signIn?.phase === "failed" ? (
              <p role="alert" className="text-sm text-destructive-foreground">
                {signIn.message}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" onClick={cancel}>
            <T>Cancel</T>
          </Button>
          {signIn?.phase === "failed" ? (
            <Button onClick={() => void begin()}>
              <T>Try again</T>
            </Button>
          ) : open?.waiting === false ? (
            finishButton
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );

  return { begin, dialog };
}
