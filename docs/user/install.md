# Install Chitti

Chitti runs coding agents on your computer or server. You control them from the desktop app or a browser. Install Chitti first on the machine where your agents will run.

Every download is on the [releases page](https://github.com/sriram369/chitti/releases/latest). Each release lists the checksum of its files in `SHA256SUMS`.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch Chitti first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Desktop app

Chitti is released for the Mac only for now. Paste this into Terminal:

```bash
curl -fsSL https://github.com/sriram369/chitti/releases/latest/download/install-mac.sh | sh
```

It downloads the latest release, compares it with the release's checksum, puts Chitti in **Applications** and opens it. If your account may not change **Applications**, Chitti goes in the **Applications** folder inside your home folder. Later versions install from [inside the app](./updating.md#on-a-mac).

You can also download the app yourself:

| Mac           | File                  |
| ------------- | --------------------- |
| Apple silicon | `.dmg` ending `arm64` |
| Intel         | `.dmg` ending `x64`   |

Open the file and drag Chitti into **Applications**. The app is not signed by Apple yet, so your Mac blocks a copy that came through a browser the first time you open it. Go to **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**. You do this once. Updates from inside the app are not blocked.

### Windows and Linux

There are no downloads for Windows and Linux yet. The code for both is here, and these guides cover them, but nobody has tested Chitti on them. You can [build it from source](../operations/00_development.md#first-checkout) to try it.

On Linux, make the AppImage executable and run it directly: `chmod +x ./Chitti-*.AppImage && ./Chitti-*.AppImage`. An extracted copy cannot update itself. If you already extracted the app, point your shortcut to the original AppImage.

### The `chitti` command

The desktop app bundles `chitti` and sets it up on first launch (manage it anytime under **Settings → About → chitti command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `chitti app` (or `chitti app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). Chitti manages its own server runtime inside WSL automatically. With **WSL only** on, the `chitti` command installs inside that distro, where it uses the same server and data as the app.

## Command line

You only need this on a machine without the desktop app, such as a server. Install the `chitti` command to `~/.local/bin`:

```bash
# macOS / Linux
curl -fsSL https://github.com/sriram369/chitti/releases/latest/download/install.sh | sh
```

```powershell
# Windows (PowerShell)
irm https://github.com/sriram369/chitti/releases/latest/download/install.ps1 | iex
```

Set `CHITTI_VERSION=<ver>` to pin a version. Chitti is not on npm. Until Windows and Linux are released, this works on Macs with Apple silicon only.

| Task                          | Command                                                                     |
| ----------------------------- | --------------------------------------------------------------------------- |
| Start server and open web app | `chitti` (or `chitti ./my-project`)                                         |
| Start server without browser  | `chitti serve`                                                              |
| Set up remote access          | `chitti up` ([Remote access](./remote-access.md))                           |
| Run in the background         | `chitti service install` ([Background service](./background-service.md))    |
| Update                        | `chitti update`                                                             |
| Reclaim database space        | `chitti doctor` ([Details](./background-service.md#reclaim-database-space)) |
| Uninstall                     | `chitti uninstall`                                                          |

If `chitti` reports a server is already running, connect with `chitti pair` or pass a separate `--base-dir`. Run `chitti --help` for all commands.

### Intel Macs

There is no standalone `chitti` binary for Intel Macs. Use the desktop app, or build a server from source with `vp` ([development runbook](https://github.com/sriram369/chitti/blob/main/docs/operations/00_development.md#first-checkout)):

```bash
git clone https://github.com/sriram369/chitti
cd chitti && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

## Providers

Open **Settings → Providers**, select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**. **Add provider** adds another account or provider to the environments you choose. If Codex, Claude or Antigravity is missing on an environment, you can install it there as you sign in. The same page updates a provider that is behind, or shows the command to run when Chitti can't update that installation.

| Provider           | Install and authenticate                                                                                                                | Guide                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**          | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**         | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**     | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**    | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**       | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**           | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**             | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**      | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**             | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **GitHub Copilot** | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the Welcome page or Settings.   | [GitHub Copilot](./providers-copilot.md)  |
| **ACP Registry**   | Add other agents in **Settings → Providers → Add provider → More agents**.                                                              | [ACP](./providers-acp.md)                 |

- **Command**: If a CLI isn't on the server's `PATH` (common with version managers), set **Command** in the provider's settings.
- **Updates**: Select an outdated provider and click **Update** (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during Chitti's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
CHITTI_CODEX_PROBE_TIMEOUT_MS=60000 CHITTI_CLAUDE_PROBE_TIMEOUT_MS=60000 chitti serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `CHITTI_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `CHITTI_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `CHITTI_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `CHITTI_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `CHITTI_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `CHITTI_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `CHITTI_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `CHITTI_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `CHITTI_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `CHITTI_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how Chitti works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating Chitti](./updating.md): keep apps, servers, and providers up to date.
