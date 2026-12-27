# CLI reference (`chitti`)

The `chitti` command runs and manages Chitti servers, background services, remote access, threads, workflows, and diagnostics. Run `chitti --help` or `chitti <command> --help` for full flags.

See [Install Chitti](./install.md#command-line) for installation (`curl -fsSL https://github.com/sriram369/chitti/releases/latest/download/install.sh | sh`, `irm https://github.com/sriram369/chitti/releases/latest/download/install.ps1 | iex`, or `npx chitti@latest`).

## Running and connecting

| Command                  | Description                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `chitti [path]` / `chitti start` | Start a foreground server and open the web app (optionally in a project directory).                                              |
| `chitti serve`               | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                     |
| `chitti app [path]`          | Open a directory as a project/thread in the running desktop app.                                                                 |
| `chitti up`                  | Interactive setup for remote access (Chitti Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `chitti connect`             | Manage Chitti Connect (`chitti connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).                     |
| `chitti status`              | Show how other devices can reach this host (`--json`).                                                                           |
| `chitti pair`                | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                    |

## Background service and updates

| Command               | Description                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chitti service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `chitti update [version]` | Update `chitti` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                                    |
| `chitti install`          | Install this version as the `chitti` command. To install the background service, run `chitti service install`.                                              |
| `chitti uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.chitti/userdata` and `service.env`).                                        |

## Threads, projects, and workflows

| Command       | Description                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chitti thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `settle`, `unsettle`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-chitti-thread). |
| `chitti project`  | Manage projects on the host (e.g. `chitti project add <path> --track <folder>`).                                                                                                                                                                     |
| `chitti workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                                           |

## Environments, auth, themes, and policy

| Command          | Description                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chitti environment` | Name this environment on every device (`chitti environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `chitti auth`        | Manage pairing codes, sessions, and Chitti Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                |
| `chitti theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                   |
| `chitti policy`      | Validate, inspect, sign, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`, `sign`).                               |

## Diagnostics and maintenance

| Command            | Description                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `chitti doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `chitti browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `chitti browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `chitti trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `chitti triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Chitti triage playbook.                    |
| `chitti feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
