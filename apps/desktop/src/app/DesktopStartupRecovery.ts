import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import { compareSemverVersions } from "@t3tools/shared/semver";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type * as Electron from "electron";
import { msg } from "gt-i18n";

import * as ElectronApp from "../electron/ElectronApp.ts";
import * as ElectronShell from "../electron/ElectronShell.ts";
import * as ElectronTheme from "../electron/ElectronTheme.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import { m } from "../i18n/messages.ts";
import * as DesktopUpdates from "../updates/DesktopUpdates.ts";
import { canUndoUpdate, removeUpdateLeftovers } from "../updates/MacAppReplacement.ts";
import type { BackendStartupFailure } from "../backend/DesktopBackendManager.ts";
import * as DesktopBackendPool from "../backend/DesktopBackendPool.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { desktopIssueReportUrl } from "./desktopIssueReport.ts";
import * as DesktopObservability from "./DesktopObservability.ts";
import * as DesktopState from "./DesktopState.ts";
import { escapeHtml, renderHtml } from "../DesktopHtml.ts";
import recoveryTemplate from "./startupRecovery.html?raw";

const RELEASES_URL = "https://github.com/sriram369/chitti/releases";
// Buttons are plain links to this host; will-navigate cancels them and runs the action.
const ACTION_ORIGIN = "https://startup-recovery.invalid";

const { logInfo, logWarning } = DesktopObservability.makeComponentLogger(
  "desktop-startup-recovery",
);

export type StartupRecoveryOffer =
  | { readonly _tag: "Checking" }
  | { readonly _tag: "Update"; readonly version: string }
  | { readonly _tag: "Downloading"; readonly version: string; readonly percent: number | null }
  | { readonly _tag: "Releases" }
  | { readonly _tag: "ManagedPolicy" };

const STARTUP_RECOVERY_ACTIONS = ["update", "retry", "releases", "report", "copy", "quit"] as const;
type StartupRecoveryAction = (typeof STARTUP_RECOVERY_ACTIONS)[number];

// Even a build that failed before readiness may have migrated the database past the last good version.
function isRecoveryUpdate(update: DesktopUpdateState, version: string) {
  return (
    version !== update.notAppliedVersion &&
    compareSemverVersions(version, update.currentVersion) > 0
  );
}

export function resolveStartupRecoveryOffer(
  update: DesktopUpdateState,
  kind: BackendStartupFailure["kind"],
): StartupRecoveryOffer {
  if (
    update.status === "downloading" &&
    update.availableVersion !== null &&
    isRecoveryUpdate(update, update.availableVersion)
  ) {
    return {
      _tag: "Downloading",
      version: update.availableVersion,
      percent: update.downloadPercent,
    };
  }
  const updateVersion =
    update.downloadedVersion ?? (update.status === "available" ? update.availableVersion : null);
  if (updateVersion !== null && isRecoveryUpdate(update, updateVersion)) {
    return { _tag: "Update", version: updateVersion };
  }
  // A newer release can know a key this one refuses; an older one or the releases page cannot help.
  if (kind === "managed-policy") return { _tag: "ManagedPolicy" };
  if (update.enabled && (update.status === "idle" || update.status === "checking")) {
    return { _tag: "Checking" };
  }
  return { _tag: "Releases" };
}

const actionLink = (action: StartupRecoveryAction, label: string, primary = false) =>
  `<a class="button${primary ? " primary" : ""}" href="${ACTION_ORIGIN}/${action}">${escapeHtml(label)}</a>`;

/** What went wrong and what to do about it, in words that need no knowledge of the app. */
function explainFailure({ kind, output }: BackendStartupFailure): readonly [string, string] {
  switch (kind) {
    case "managed-policy":
      return [
        m(msg("Your organization's settings stopped Chitti from starting.")),
        m(msg("Send the details below to your IT administrator.")),
      ];
    case "incompatible-database":
      return [
        m(msg("A different version of Chitti saved your data, and this one can't open it.")),
        m(msg("Your data is safe. Get the newest version to open it.")),
      ];
    case "timeout":
      return [
        m(msg("Chitti is taking too long to start.")),
        m(msg("Your computer may be busy. Wait a moment, then try again.")),
      ];
    case "generic":
      if (output.includes("EADDRINUSE")) {
        return [
          m(msg("Another app is using the connection Chitti needs.")),
          m(msg("Quit any other copy of Chitti, then try again.")),
        ];
      }
      if (/ENOSPC|SQLITE_FULL|database or disk is full/.test(output)) {
        return [
          m(msg("Your computer's disk is full.")),
          m(msg("Free up some space, then try again.")),
        ];
      }
      return [
        m(msg("Something went wrong while Chitti was starting.")),
        m(msg("Try again. If it keeps happening, report it so we can fix it.")),
      ];
  }
}

function describeOffer(offer: StartupRecoveryOffer): string {
  switch (offer._tag) {
    case "Checking":
      return m(msg("Checking for a newer version…"));
    case "Update":
      return m(msg`Version ${{ version: offer.version }} is available. It can contain a fix.`);
    case "Downloading":
      return offer.percent === null
        ? m(msg`Downloading ${{ version: offer.version }}.`)
        : m(
            msg`Downloading ${{ version: offer.version }} (${{ percent: String(Math.floor(offer.percent / 10) * 10) }}%).`,
          );
    case "Releases":
    case "ManagedPolicy":
      return "";
  }
}

function buildStartupRecoveryHtml(input: {
  readonly appVersion: string;
  readonly failure: BackendStartupFailure;
  readonly offer: StartupRecoveryOffer;
  readonly retrying: boolean;
  readonly logDir: string;
}): string {
  const { failure, offer } = input;
  const [reason, advice] = explainFailure(failure);
  const managed = offer._tag === "ManagedPolicy";
  const actions = [
    ...(offer._tag === "Update"
      ? [actionLink("update", m(msg`Update to ${{ version: offer.version }}`), true)]
      : []),
    ...(input.retrying
      ? []
      : [actionLink("retry", m(msg("Try again")), offer._tag !== "Update" && !managed)]),
    ...(offer._tag === "Releases"
      ? [actionLink("releases", m(msg("Get the newest version")))]
      : []),
    ...(managed ? [] : [actionLink("report", m(msg("Report on GitHub")))]),
    actionLink("quit", m(msg({ context: "button, quits the app" })`Quit`)),
  ];
  const footer = m(
    msg`Version ${{ version: input.appVersion }}. Logs: ${{ logDir: input.logDir }}`,
  );
  return renderHtml(recoveryTemplate, {
    title: escapeHtml(m(msg("Chitti couldn't start"))),
    reason: escapeHtml(reason),
    advice: escapeHtml(input.retrying ? m(msg("Trying again…")) : advice),
    offer: escapeHtml(describeOffer(offer)),
    actions: actions.join(" "),
    open: managed ? "open" : "",
    details: escapeHtml(m(msg("Show details"))),
    copy: actionLink("copy", m(msg("Copy details"))),
    output: escapeHtml(technicalDetails(failure)),
    footer: escapeHtml(footer),
  });
}

const technicalDetails = ({ reason, output }: BackendStartupFailure) =>
  [reason, output.trim()].filter(Boolean).join("\n\n");

/** Shows a self-contained error window while the primary backend fails to start, so a broken release still opens. */
export const listen: Effect.Effect<
  void,
  never,
  | DesktopState.DesktopState
  | DesktopUpdates.DesktopUpdates
  | DesktopBackendPool.DesktopBackendPool
  | DesktopEnvironment.DesktopEnvironment
  | FileSystem.FileSystem
  | ElectronApp.ElectronApp
  | ElectronShell.ElectronShell
  | ElectronTheme.ElectronTheme
  | ElectronWindow.ElectronWindow
  | Scope.Scope
> = Effect.gen(function* () {
  const { primaryBackendStartup, quitting } = yield* DesktopState.DesktopState;
  const updates = yield* DesktopUpdates.DesktopUpdates;
  const pool = yield* DesktopBackendPool.DesktopBackendPool;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const electronApp = yield* ElectronApp.ElectronApp;
  const electronShell = yield* ElectronShell.ElectronShell;
  const electronTheme = yield* ElectronTheme.ElectronTheme;
  const electronWindow = yield* ElectronWindow.ElectronWindow;
  const runFork = Effect.runForkWith(yield* Effect.context<never>());

  const windowRef = yield* Ref.make(Option.none<Electron.BrowserWindow>());
  const failureRef = yield* Ref.make(Option.none<BackendStartupFailure>());
  const renderedHtmlRef = yield* Ref.make("");
  const checkedRef = yield* Ref.make(false);
  const retryingRef = yield* Ref.make(false);
  let backendHasStarted = false;
  const { latest, changes: updateChanges } = yield* updates.subscribe;
  const updateStateRef = yield* Ref.make(latest);

  const offer = Effect.all([Ref.get(updateStateRef), Ref.get(failureRef)]).pipe(
    Effect.map(([state, failure]) =>
      resolveStartupRecoveryOffer(state, Option.isSome(failure) ? failure.value.kind : "generic"),
    ),
  );

  const render = Effect.gen(function* () {
    const window = yield* Ref.get(windowRef);
    const failure = yield* Ref.get(failureRef);
    if (Option.isNone(window) || Option.isNone(failure) || window.value.isDestroyed()) return;
    const html = buildStartupRecoveryHtml({
      appVersion: environment.appVersion,
      failure: failure.value,
      offer: yield* offer,
      retrying: yield* Ref.get(retryingRef),
      logDir: environment.logDir,
    });
    if ((yield* Ref.getAndSet(renderedHtmlRef, html)) === html) return;
    void window.value.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  });

  const runAction = Effect.fn("desktop.startupRecovery.runAction")(function* (
    action: StartupRecoveryAction,
  ) {
    yield* logInfo("startup recovery action", { action });
    const current = yield* offer;
    switch (action) {
      case "update": {
        if (current._tag !== "Update") return;
        let state = yield* updates.getState;
        if (state.downloadedVersion === null) {
          // The download re-checks first, so it can fetch a newer build than the one offered.
          const download = yield* updates.download;
          if (!download.completed) return;
          state = download.state;
        }
        if (state.downloadedVersion !== null && isRecoveryUpdate(state, state.downloadedVersion)) {
          yield* updates.installPrepared(state.downloadedVersion);
        }
        return;
      }
      case "retry": {
        if (yield* Ref.getAndSet(retryingRef, true)) return;
        yield* render;
        const primary = yield* pool.primary;
        // One that is stuck still runs, and starting it again would do nothing.
        yield* primary.stop();
        yield* primary.start;
        return;
      }
      case "report": {
        const failure = yield* Ref.get(failureRef);
        if (Option.isNone(failure)) return;
        yield* electronShell.openExternal(
          desktopIssueReportUrl(environment, {
            title: `Chitti couldn't start: ${explainFailure(failure.value)[0]}`,
            error: technicalDetails(failure.value),
          }),
        );
        return;
      }
      case "releases":
        yield* electronShell.openExternal(RELEASES_URL);
        return;
      case "copy": {
        const failure = yield* Ref.get(failureRef);
        if (Option.isNone(failure)) return;
        yield* electronShell.copyText(
          `Chitti ${environment.appVersion} (${environment.platform} ${environment.processArch}) could not start.\n${technicalDetails(failure.value)}`,
        );
        return;
      }
      case "quit":
        yield* electronApp.quit;
        return;
    }
  });

  const show = Effect.fn("desktop.startupRecovery.show")(
    function* () {
      if (yield* Ref.get(quitting)) return;
      // A visible boot shell still needs recovery if the backend has never started.
      const main = yield* electronWindow.main;
      if (
        backendHasStarted &&
        !Option.exists(
          yield* Ref.get(failureRef),
          (failure) => failure.kind === "incompatible-database",
        ) &&
        Option.isSome(main) &&
        !main.value.isDestroyed() &&
        main.value.isVisible()
      )
        return;
      const existing = yield* Ref.get(windowRef);
      if (Option.isSome(existing) && !existing.value.isDestroyed()) {
        yield* render;
        yield* electronWindow.reveal(existing.value);
        return;
      }
      const shouldUseDarkColors = yield* electronTheme.shouldUseDarkColors;
      const window = yield* electronWindow.create(
        {
          width: 640,
          height: 480,
          minWidth: 420,
          minHeight: 320,
          show: false,
          title: m(msg("Chitti couldn't start")),
          autoHideMenuBar: true,
          backgroundColor: shouldUseDarkColors ? "#0f0f0f" : "#ededed",
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            javascript: false,
          },
        },
        { auxiliary: true },
      );
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event, url) => {
        event.preventDefault();
        const action = STARTUP_RECOVERY_ACTIONS.find((name) => url === `${ACTION_ORIGIN}/${name}`);
        if (action !== undefined) runFork(runAction(action));
      });
      window.once("ready-to-show", () => {
        if (!window.isDestroyed()) window.show();
      });
      window.once("closed", () => {
        runFork(
          Ref.set(windowRef, Option.none()).pipe(Effect.andThen(Ref.set(renderedHtmlRef, ""))),
        );
      });
      yield* Ref.set(windowRef, Option.some(window));
      yield* render;
      yield* logInfo("startup recovery window shown");
    },
    Effect.catch((error) =>
      logWarning("could not show startup recovery", { errorTag: error._tag }),
    ),
  );

  const close = Effect.gen(function* () {
    const window = yield* Ref.getAndSet(windowRef, Option.none());
    if (Option.isSome(window) && !window.value.isDestroyed()) window.value.close();
  });

  const closeWhenMainReady = Effect.gen(function* () {
    if ((yield* SubscriptionRef.get(primaryBackendStartup))._tag !== "Ready") return;
    const main = yield* electronWindow.main;
    if (Option.isSome(main) && !main.value.isDestroyed() && main.value.isVisible()) yield* close;
  });

  yield* electronApp.on(
    "browser-window-created",
    (_event: Electron.Event, window: Electron.BrowserWindow) => {
      window.on("show", () => runFork(closeWhenMainReady));
    },
  );

  yield* updateChanges.pipe(
    Stream.runForEach((state) => Ref.set(updateStateRef, state).pipe(Effect.andThen(render))),
    Effect.forkScoped,
  );

  yield* SubscriptionRef.changes(primaryBackendStartup).pipe(
    Stream.runForEach(
      Effect.fn("desktop.startupRecovery.onStartupChange")(function* (startup) {
        if (startup._tag === "Ready") {
          backendHasStarted = true;
          yield* removeUpdateLeftovers;
          yield* Ref.set(failureRef, Option.none());
          yield* Ref.set(retryingRef, false);
          yield* closeWhenMainReady;
          return;
        }
        if (startup._tag !== "Failing") return;
        // A slow start can still finish. Anything else hands over to the version before the update.
        if (startup.kind !== "timeout" && (yield* canUndoUpdate)) {
          yield* logWarning("the new version could not start; bringing the previous one back");
          yield* electronApp.quit;
          return;
        }
        const retried = yield* Ref.getAndSet(retryingRef, false);
        // Keep the first crash details, unless the person tried again or a retry was refused.
        const previous = yield* Ref.get(failureRef);
        if (
          Option.isSome(previous) &&
          !retried &&
          (startup.kind === "generic" || previous.value.kind === startup.kind)
        )
          return;
        const { _tag, ...failure } = startup;
        yield* Ref.set(failureRef, Option.some(failure));
        // The backend manager already logs each failure's reason.
        yield* logWarning("primary backend failing to start");
        yield* show();
        if (!(yield* Ref.getAndSet(checkedRef, true))) {
          yield* updates.check("startup-recovery").pipe(Effect.forkScoped);
        }
      }),
    ),
    Effect.catchCause((cause) =>
      Effect.logWarning("startup recovery stopped", cause).pipe(
        Effect.annotateLogs({ component: "desktop-startup-recovery" }),
      ),
    ),
    Effect.forkScoped,
  );

  // macOS keeps running with no windows; the Dock icon must bring the error back.
  yield* electronApp.on("activate", () => {
    runFork(
      Ref.get(failureRef).pipe(
        Effect.flatMap((failure) => (Option.isSome(failure) ? show() : Effect.void)),
      ),
    );
  });
});
