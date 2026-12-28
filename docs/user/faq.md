# FAQ

## Is Chitti a harness?

No. A harness turns an LLM into an agent: it supplies the tools, the loop that runs them and the results. Claude Code's Agent SDK and Codex App Server are harnesses. Chitti drives those harnesses through one interface. It does not work without at least one installed agent.

Bring your own: Claude Code, Codex, Grok Build, OpenCode, Google Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot, or any [ACP agent](./providers-acp.md). See [Provider setup](./install.md#providers).

## Why use Chitti instead of Claude Code or the Codex app?

- **Your own agents**: Give each agent a name, a job and its own instructions, and chat with it. See [Agents](./agents.md).
- **Your own subscription**: Use Claude, Codex and every other provider you already have in one place.
- **Work from another computer**: Run Chitti on one machine and use it from a browser or the desktop app on another. See [Remote access](./remote-access.md).
- **Open source (MIT)**: Read it, change it and build your own.

## Is Chitti made by T3 Tools?

No. Chitti is built on the source code of T3 Code by T3 Tools, Inc. It is an unofficial project, not affiliated with, endorsed by or maintained by T3 Tools, Inc. See [NOTICE.md](https://github.com/sriram369/chitti/blob/main/NOTICE.md).

## Can I use Chitti with my Claude Code subscription?

Yes.

## How much does Chitti cost?

Nothing. You pay your own model and agent providers. There is no Chitti account.

## Can I fork or redistribute Chitti?

Yes. The source code is under the [MIT License](https://github.com/sriram369/chitti/blob/main/LICENSE). The license does not cover the names and logos of T3 Tools. See [NOTICE.md](https://github.com/sriram369/chitti/blob/main/NOTICE.md).

## How do I use Chitti from another computer?

Your agents run where the Chitti server runs: your desktop, a server or a VPS. Connect to it over your LAN, Tailscale or SSH. See [Remote access](./remote-access.md).

## Is there a phone app?

No. A phone or tablet can open a paired Chitti in its browser over your LAN or Tailscale. The computer that runs the agents must stay on. See [Remote access](./remote-access.md).

## Why does my remote connection keep dropping?

Open **Settings → Environments**, select the machine, and choose **Details**. The first failed check names the cause. See [Troubleshooting](./remote-access.md#troubleshooting).

## Will I get banned for using my subscription?

Chitti runs each provider's own CLI or SDK on your machine, with your own sign-in. The provider's terms still apply to how you use it.

## Can I add a bunch of accounts for one provider?

Chitti intentionally does not include an automatic multi-account switcher to avoid risking provider TOS bans. Adding a separate work/personal account is supported ([Codex](./providers-codex.md#use-multiple-accounts), [Claude](./providers-claude.md#multiple-accounts-and-presets)). For larger pools managed externally (e.g. via [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)), Chitti can display pooled limits under Usage ([Connect a hub](./usage.md#connect-a-cliproxyapi-hub)).

## Can I use an API key or OpenRouter instead of a subscription?

Yes. Add another provider instance in **Settings → Providers** with its own environment variables and endpoint (your subscription setup stays untouched). See [OpenRouter for Claude](./providers-claude.md#openrouter-and-local-routers) and [Providers](./install.md#providers).

## Does Chitti support local models?

No. Chitti focuses on frontier coding agents.

## Does my code go to Chitti servers?

No. There are no Chitti servers. Code and prompts go directly from your machine to the provider you choose. Chitti sends no usage data, and reports an error only when you press **Report on GitHub**. The [privacy page](../../PRIVACY.md) lists everything that leaves your computer.

## Worktrees are eating my disk. How do I clean them up?

Enable automatic cleanup in **Settings → Worktrees → Cleanup**, or run **Delete now** in **Settings → Maintenance → Cleanup**. See [Storage cleanup](./project-settings.md#storage-cleanup).

## Is there voice input?

Yes. Speech can be transcribed on your own computer, on a connected environment, or by a cloud provider you set up. See [Voice input](./voice-input.md).

## Does it work on Windows, Mac, and Linux?

Yes, all three (desktop app and CLI). Note: there is no standalone `chitti` binary for Intel Macs (use the desktop app there), and Windows users can also run agents inside WSL. See [Install](./install.md).

## Why is my provider not showing up?

Usually the provider CLI is not installed, not signed in, or not on the `PATH` of the **server machine** (especially with version managers). Authenticate on the server machine first (e.g. `codex login` or `claude auth login`) and set **Command** in **Settings → Providers** if needed.
