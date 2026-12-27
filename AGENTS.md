# Chitti

Chitti is a desktop app for a personal team of AI agents. Each agent has a name, a designation, a face, its own folder and its own instructions, and people chat with it like a colleague. It is built on T3 Code: a Node WebSocket server wraps coding agents (Codex, Claude Code, Cursor, Grok, OpenCode, Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot) and serves the web and desktop interface. Chitti's own records live in `chitti-core`, a Rust program the server runs.

## What we do not compromise on

1. **Private.** Nothing is sent anywhere the person did not ask for: no usage data, no crash reports, no server of ours. A change to what leaves the computer changes [PRIVACY.md](PRIVACY.md) in the same pull request.
2. **The person decides.** Anything that leaves the computer in their name, such as an email, waits for their approval. Agents never approve for each other.
3. **Plain.** It should make sense to someone who has never opened a terminal. Screens say what a thing does in everyday words.
4. **Fast.** Watch for data sent too often over the socket, animations that repaint all the time and long lists that render everything.
5. **Close to T3 Code.** We take in its releases, so a small hook in its files beats a rewrite. Read [upstream.md](docs/internals/upstream.md) before changing a name, a path, an address or anything T3 Code owns.

Fight for the smallest model that makes the right behavior unsurprising. Do not keep complexity because it exists, and do not add machinery because it looks impressive.

## Terminology

- **you**: the agent reading this file. **user**: the person using Chitti. **agent**: usually a Chitti agent, which is a record in `chitti-core` plus a folder, a project and one lasting thread. In T3 Code's own code it means any coding agent.
- Other terms (environment, project, thread, turn, provider, checkpoint): [00_glossary.md](docs/internals/00_glossary.md).

## The four ways to hurt yourself

1. **Killing by pattern.** Never `pkill -f`, `pgrep | kill`, or `kill` a PID you found by matching a name, path, or worktree string. Your own agent process has this worktree's path in its argv, and this machine runs several other dev servers at once. Kill only a PID you captured at spawn, or the owner of your port from `ss -H -ltnp` after confirming `/proc/<pid>/cwd` is your worktree.
2. **Writing to the live install.** `~/.chitti/userdata` is an installed Chitti's database and `~/.t3/userdata` an installed T3 Code's, both possibly in use while you work. Reading or copying from it is fine. Never start a server against it, never open it read-write, never clean it up.
3. **Baking in origins.** Never set `VITE_HTTP_URL` or `VITE_WS_URL` for dev. Dev is single-origin and Vite proxies `/api`, `/ws`, `/oauth`, and `/.well-known`. Setting them bakes localhost into the bundle and silently breaks every remote browser.
4. **Unbounded loop scripts.** Cap ad hoc scripts that build, bundle, or replay data in a loop. Filling RAM gets other agents' sessions killed too. On Linux, wrap the command: `systemd-run --user --scope --quiet --collect --slice-inherit -p MemoryMax=4G -p MemorySwapMax=0 -- timeout -k 10 300 <command>` (`--scope` keeps it in your shell rather than detaching; `-k 10` kills it if it ignores SIGTERM). Where unavailable, cap item count and run time. After an unexpected kill (exit 137), make the job smaller before you run it again.

## Hit every surface

The most common defect is a change that works on the path you tested and is missing everywhere else. Before calling anything done, walk this list:

- **Entry points.** Chat, Settings, command palette and keybindings.
- **Clients.** Web and desktop (Electron shell and IPC), at desktop and phone width, in light and dark.
- **Shared logic.** Logic that does not draw goes in `packages/client-runtime`. Look for an existing copy first.
- **Providers.** Every provider adapter needs a decision, even if it is "not supported here".
- **Contracts.** Changes to what goes over the wire go in `packages/contracts`.
- **Reverse states.** Every way in needs a way out and a way to see it (archive and restore, close and reopen). A one-way door is a bug.
- **Languages.** Copy goes through `apps/web/src/i18n` and `apps/desktop/src/i18n` ([14_i18n.md](docs/internals/14_i18n.md)).
- **Docs.** Check whether the change makes existing guidance wrong.

## Dev servers and test data

See [00_development.md](docs/operations/00_development.md) for setup, ports, seeding (`vp run migrate-dev-db`), and [reusable dev auth](docs/operations/00_development.md#reusable-dev-credential). Agent-specific rules:

- **Worktree setup:** Wait while `.chitti/setup-running` names a live PID; do not run `vp i` concurrently. If no `.chitti/setup-*` marker exists, run `vp i` yourself.
- **Process lifecycle:** Start dev servers and builds from your own shell so they exit with your session - never detach with `systemd-run`, `nohup`, `setsid`, or `tmux` unless asked. Stop background tasks with your harness's own stop (`vp` does not forward SIGTERM to child Vite/server processes).
- **Sharing (`vp run dev --share`):** Wait for `pairingUrl:` and hand the full URL to the user. Never wire `tailscale serve` by hand, open the URL yourself, or consume the user's one-time pairing link. Mint another with `node apps/server/src/bin.ts pair` if needed.
- **Test data:** Always copy in (never symlink) and refresh `statev2.sqlite`, not `state.sqlite`. Bring `secrets` / `settings.json` only if the flow under test needs them.
- **Extra checkouts:** Put `git worktree add` next to this worktree, not in `/tmp`, and remove it when done.

## Verifying

- Before you push, run `vp run check` (format, lint, type errors and the Effect rules in one pass; about a minute and 12 GB of RAM, or pass paths to check part of the workspace) and the tests near your change. CI runs the whole suite.
- Iterate with `vp test run <files>` (add `-t "<name>"` for large files). For `chitti-core`, run `vp run test:chitti-core`, `cargo fmt` and `cargo clippy`. Plain `vp lint` and `vp check` fail with an unknown `effecttsgo` plugin: only this script loads the Effect build of Oxlint. Run `node -e` snippets from the owning package (`effect` does not resolve from repo root).
- Proof of a fix is not automatically a permanent test: commit a new test only when it clears the keep bar in [15_testing.md](docs/internals/15_testing.md) (zero new tests is valid, and almost never add a new standalone test file for a single bug fix). Follow [15_testing.md](docs/internals/15_testing.md) for draining async work (no sleeps/polling), web browser tests (`await using screen = await render(...)`).
- Give visible changes one pass in the running app (`test-chitti-app` skill; subagents do not launch dev servers). Look at the result and use the feature as a person would, then fix anything rough before handing back. Use the free `Replay (dev)` provider unless the change depends on a real one, and then its cheapest model.

## Commits and pull requests

- Never open a pull request or push unless you were asked to.
- Commit titles are a plain sentence that says what changes: "Keep an agent's draft when you switch chats". No agent as co-author.
- One request is one pull request. Say what was wrong, what you did, and how you know it works, with before and after pictures for anything people see. Never commit those pictures.

## Documentation

Most code changes do not need an internal documentation change. Agents can read the code.

- `docs/internals/` is for architectural decisions and their reasons, constraints that span components, and implementation traps that are hard to discover from the source. Before adding a paragraph, ask what a maintainer would get wrong without it. If reading the relevant code answers the question, leave it out.
- Do not document every feature, enumerate fields, methods, constants, timeouts, or migration numbers, narrate control flow, maintain file catalogs, or append PR summaries. Anything that can drift will drift; types, tests, and code already record the implementation. The glossary defines shared vocabulary; it is not a feature index.
- A local reason the code can't show goes in a short nearby code comment. Use an internal doc when the reasoning crosses boundaries or needs context the code cannot carry well. Link to the relevant source instead of copying it.
- When a documented decision or constraint changes, rewrite or remove the affected text. Do not append another account of the new behavior. A new internal page needs a distinct, durable reason to exist.
- `docs/user/` helps users accomplish tasks in the shipped product's voice, without implementation details or contributor tooling. Focus on what a feature does, how to start, and anything unintuitive - not descriptions of buttons, layouts, or UI tweaks.
- `docs/operations/` holds maintainer setup, release, and debugging runbooks. Keep end-user server instructions in `docs/user/`.

## Plans and work artifacts

- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).
- A merged pull request is the record of how something was built.

## Where code lives

- `native/chitti-core` - Chitti's own records in SQLite (Rust). It talks to the server over stdin and stdout, opens no port, and exits when stdin closes. `chitti-core mail` is the separate email process.
- `apps/server` - WebSocket, event-sourced orchestration (`Orchestrator` → `EventSink` → `EffectWorker`), providers, checkpointing. `src/chitti` runs `chitti-core` and joins its records to projects and threads.
- `apps/web` - React/Vite UI, wrapped by `apps/desktop` (Electron). `src/components/agents` is the agents list and dialogs.
- `packages/contracts` - Effect/Schema wire contracts plus small derived helpers. No heavy runtime logic.
- `packages/shared` - shared runtime utils, subpath exports, no barrel.
- `packages/client-runtime` - client connection and domain state.

### Internal docs by area

Read the matching doc before changing code in that area.

| Area                                       | Read first                                                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Architecture & orchestration               | [00_glossary.md](docs/internals/00_glossary.md), [01_architecture.md](docs/internals/01_architecture.md)                     |
| Server Effect services & errors            | [02_effect-services.md](docs/internals/02_effect-services.md)                                                                |
| Providers & ACP                            | [03_providers.md](docs/internals/03_providers.md)                                                                            |
| Auth, MCP, guest links, assets, security   | [04_environment-auth.md](docs/internals/04_environment-auth.md), [19_security-model.md](docs/internals/19_security-model.md) |
| Remote routes, peer links, previews        | [05_remote.md](docs/internals/05_remote.md)                                                                                  |
| Server updates & crash recovery            | [07_server-updates.md](docs/internals/07_server-updates.md)                                                                  |
| Client connection & sync runtime           | [09_connection-runtime.md](docs/internals/09_connection-runtime.md)                                                          |
| Web UI primitives, styles & React Compiler | [10_web-ui.md](docs/internals/10_web-ui.md)                                                                                  |
| Translations & UI copy                     | [14_i18n.md](docs/internals/14_i18n.md)                                                                                      |
| Writing & reviewing tests                  | [15_testing.md](docs/internals/15_testing.md)                                                                                |
| Wire budgets, server metrics & perf        | [16_performance-regressions.md](docs/internals/16_performance-regressions.md)                                                |
| Repo & package scripts                     | [17_scripts.md](docs/internals/17_scripts.md)                                                                                |

## Taste

- Complexity belongs at the adapter boundary. Orchestration stays pure, UI stays dumb.
- Client mutations use `createEnvironmentRpcCommand`, declare protected methods in `CLIENT_GUARDED_RPC_SCOPES`, and gate UI with `permissionAtom` (server stays authoritative). Keep raw RPC clients inside `rpc/`.
- Server features are Effect services using `Effect.fn("Service.operation")` with thin transport handlers; see [02_effect-services.md](docs/internals/02_effect-services.md).
- `apps/web/src/components/ui` exports own their look (`shadcn/no-restyle` enforces this); see [10_web-ui.md](docs/internals/10_web-ui.md).
- Inferred types over annotations. `any` is the enemy.
- Default to no comment. Write one only for a constraint, external quirk, or invariant the code can't show (1–4 lines max; `chitti/no-low-value-comments` enforces this).
- React effects are only for synchronizing with external systems. Derive in render and act in handlers; any remaining effect states its reason via `// oxlint-disable-next-line chitti/no-unreasoned-state-sync -- <why>`.
- No continuously repainting animations; they peg the GPU on high-refresh displays.
- Security matters, but do not over-index on dev-mode or maintainer-only features. Read the [security model](docs/internals/19_security-model.md) before auditing or triaging reports.
- If a rule here fights the task in front of you, say so loudly and get a human sign-off before breaking it.
