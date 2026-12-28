# Chitti User Guide

This guide explains how Chitti works, what you need before you start, and where to find the page for each feature.

## How Chitti works

Chitti is an open-source desktop app for your own team of AI agents. You give each agent a name, a job and its own instructions, and chat with it. The work is done by the coding agents already installed on your computer or server, such as Claude Code and Codex. You can also open Chitti in a browser on another device.

![The desktop app or a browser connects to the Chitti server on your host, which drives the coding agents installed there; agents talk directly to your provider](./images/how-it-works.svg)

### Core concepts

- **Agents**: An agent is a named helper with a designation, its own `AGENTS.md` and one lasting chat. See [Agents](./agents.md).
- **Meeting rooms**: One chat with several of your agents, who can also answer each other. See [Meeting rooms](./meeting-rooms.md).
- **Dashboard**: What waits for you, who is working and what is finished, for every chat. See [Dashboard](./dashboard.md).
- **Automations**: Work an agent does by itself at a set time, such as a morning summary. See [Automations](./automations.md).
- **Calendar**: Your Google Calendar as a week or a list, and what your agents changed in it. See [Calendar](./calendar.md).
- **Apps**: Notion, Linear, Google Calendar and GitHub for your agents. See [Apps](./apps.md).
- **CRM**: Your customers and payments. Agents suggest changes and you accept them. See [CRM](./crm.md).
- **Email**: Your mailbox. Agents can write drafts, which wait for your approval. See [Email](./email.md).
- **Host (environment) and clients**: A Chitti **server** runs on the machine that holds your code and provider CLIs, such as your laptop or a VPS. The desktop app and browsers are **clients** connected to one or more environments. The desktop app starts a server for you.
- **Chitti is not a harness on its own**: It drives the ones you already have: Claude Code, Codex, Grok Build, Google Antigravity, OpenCode, Kiro, Pi, Muse Code, fx, or any [ACP](./providers-acp.md) agent. You can switch providers or models mid-thread and even let one agent delegate tasks to another.
- **Projects**: A project points to a folder on an environment (a single Git repo, a [multi-repo folder](./multi-repo-projects.md), or a plain folder). You can also start scratch threads [without a project](./thread-sidebar.md#start-without-a-project).
- **Threads & Worktrees**: Each task gets its own **thread**. Run a thread in the project's main checkout, or choose **New worktree** to give it an isolated Git branch and working directory so multiple agents can work in parallel without stepping on each other.
- **Permission modes**: Control per thread whether an agent asks before acting (**Supervised**), auto-approves file edits (**Auto-accept edits**), uses provider auto-review (**Auto**), or runs without prompts (**Full access**).

## Prerequisites and expectations

- **Bring your own subscription or API keys**: Chitti does not resell tokens. You need at least **one installed, authenticated provider** on the host machine before starting a thread (Codex via ChatGPT and Google Antigravity can install and sign in directly from Chitti).
- **Code stays on your machine**: Your code and prompts go directly from your host machine to your chosen provider. There are no Chitti servers.
- **Your host must stay awake**: If the host machine sleeps or shuts down, agents pause until it wakes. Use the [background service](./background-service.md) for always-on hosts.
- **Git is optional but unlocks the best features**: Branching, isolated worktrees, turn diffs, and one-click PRs require a Git repository (and a signed-in host CLI or token for PRs/issues).
- **Local models**: Chitti is made for hosted coding agents. OpenAI-compatible local endpoints such as Ollama can be used for small [text generation](./text-generation.md) jobs such as thread titles.
- **Device vs. server settings**: Appearance, keybinding preferences, and saved PR views live per device; provider configs, thread rules, worktree cleanup, and scheduled tasks live on each server environment (with per-project overrides).

## Quickstart

1. **Install Chitti** on the machine where your agents will run ([Install Chitti](./install.md)).
2. **Set up at least one provider** via the [Welcome page](./welcome-page.md) or **Settings → Providers** (for example, `claude auth login` or `codex login`).
3. **Make your first agent** and say hello ([Agents](./agents.md)). To work on code, open or clone a project and start a thread ([Working with threads](./thread-sidebar.md)).
4. **Optional: use it from another computer**. Run `chitti up --lan` on the host, or turn on **Network access** in **Settings → Sharing & access** ([Remote access](./remote-access.md)).

---

## Documentation index

### Getting started

- [Install Chitti](./install.md) - Desktop app, `chitti` CLI, WSL, and provider setup.
- [Welcome page](./welcome-page.md) - First-run setup and importing existing Claude, Codex, and Pi sessions.
- [FAQ](./faq.md) - Common questions on pricing, subscriptions, privacy, limits, and troubleshooting.
- [Threads from older Chitti versions](./thread-migration.md) - V1 → V2 database migration and recovery backups.

### Everyday workflow

- [Agents](./agents.md) - Making an agent, its instructions (`AGENTS.md`), archiving and restoring.
- [Meeting rooms](./meeting-rooms.md) - One chat with several agents, who answers, and when they pause.
- [Dashboard](./dashboard.md) - Answer what your agents wait for, and see what they finished.
- [Automations](./automations.md) - Ready-made work your agents do by themselves, and when it runs.
- [Calendar](./calendar.md) - See your week, and let agents add, move and cancel events when you allow it.
- [Apps](./apps.md) - Connect Notion, Linear, Google Calendar and GitHub, and what agents may do there.
- [CRM](./crm.md) - Keep customers and payments, and accept what agents suggest.
- [Email](./email.md) - Read and answer your email, and send the drafts agents write.
- [Working with threads](./thread-sidebar.md) - Starting threads, scratch threads, pinning, settling, snoozing, archiving, and side chats.
- [Messages and context](./composer.md) - Composer formatting, attachments, queueing/steering, `@` threads/models, `#` PRs, `/goal`, stash, and rewind.
- [Permission modes](./permission-modes.md) - Supervised, Auto-accept edits, Auto, Full access, push-hook prompts, and provider differences.
- [Diffs and workspace files](./diffs.md) - Turn diffs, branch comparisons, commits view, file editor, and inline review comments.
- [Source control](./source-control.md) - GitHub, GitLab, Forgejo/Gitea, Bitbucket (Cloud and Data Center), Azure DevOps, GitCafe, Cursor Origin, Linear and Jira issues, PR review guides, stacks, and PR watching.
- [Activity log](./activity-log.md) - Inspecting tool calls, hiding work logs / Zen mode, and screen reader announcements.
- [Subagents and delegation](./subagents.md) - Parallel Chitti-delegated and provider-native subagents.
- [Context in portable handoffs](./portable-handoffs.md) - How conversation context transfers across provider switches and forks.
- [Files in question answers](./question-attachments.md) - Attaching files and images when answering agent questions.
- [Terminal](./terminal.md) - Integrated host terminals, scrollback limits, custom shells, and fish config.

### Workspace tools & media

- [Built-in browser](./browser.md) - Preview tabs, profiles, viewports, element picker, annotations, recordings, and agent browser access.
- [Import browser sessions](./browser-import.md) - Copying cookies from Chrome, Safari, Firefox, Zen, or Helium into the desktop preview browser.
- [Use Chitti as your default browser](./default-browser.md) - Opening links and HTML files in Chitti on macOS.
- [Devices](./devices.md) - Live iOS Simulators, Android Emulators, physical Android devices, SSH device hosts, and Simlock pools.
- [Visual replies and MCP apps](./html-renders.md) - Inline HTML charts/diagrams/mockups and interactive MCP Apps.
- [SnapShots](./snap-shot.md) - Desktop window capture with accessibility text attached to drafts.
- [Voice input](./voice-input.md) - On-device, environment, and cloud speech-to-text dictation and transcript cleanup.
- [Prompt links](./prompt-links.md) - Shareable prefilled draft links and thread links.

### Projects, automation & customization

- [Settings and project overrides](./project-settings.md) - Scope inheritance, pinning/archiving projects, worktree cleanup, scheduled tasks, and webhooks.
- [Project configuration (`chitti.json`) and actions](./chitti-json.md) - Checked-in repo config, setup/dev/settle scripts, and schema reference.
- [Projects with several repositories](./multi-repo-projects.md) - Multi-repo folders, external folders, submodules, and custom worktree layouts.
- [Workflows](./workflows.md) - Durable multi-stage TypeScript workflows (Labs) with schedules, webhooks, and approvals.
- [Text generation models](./text-generation.md) - Fast/cheap API models for titles, commits, PR descriptions, and voice cleanup.
- [MCP servers and skills](./tools.md) - Adding MCP servers to agent sessions and hiding skills, in `settings.json`.
- [Appearance and themes](./appearance.md) - Built-in themes, custom palettes/CSS, background images, LaTeX math, and environment themes.
- [Custom frontends on desktop](./custom-frontends.md) - Hot reload a worktree or use your own build with your existing environments.
- [Keybindings](./keybindings.md) - Shortcuts, `keybindings.json` syntax, and `when` conditions.
- [Keyboard focus](./keyboard-focus.md) - Full keyboard workspace navigation (`F6`, sidebar, and settings).

### Providers

- [Codex](./providers-codex.md) - ChatGPT sign-in, multiple CLI accounts, image generation, async questions, Daybreak.
- [Claude](./providers-claude.md) - Multi-account `CLAUDE_CONFIG_DIR`, idle compaction, skills, MCP OAuth, Claude in Chrome, OpenRouter.
- [Grok Build](./providers-grok.md) - SDK sign-in, existing threads, MCP/plugins, and permissions.
- [Antigravity](./providers-antigravity.md) - Managed runtime, Google/Vertex sign-in methods, skills, and quotas.
- [OpenCode](./providers-opencode.md) - OpenCode 1.x/2.x, local vs. external servers, compaction, and approvals.
- [Kiro](./providers-kiro.md) - Kiro CLI V3, custom agents, and permissions.
- [Pi](./providers-pi.md) - Pi setup, extensions, thinking/speed tiers, and folder trust.
- [Muse Code](./providers-muse.md) - Muse CLI, `META_API_KEY`, and limitations.
- [fx](./providers-fx.md) - fx backends, effort, skills, and permissions.
- [GitHub Copilot](./providers-copilot.md) - Copilot CLI sign-in, context window, permissions, and moving from ACP.
- [ACP providers](./providers-acp.md) - ACP Registry agents and local ACP commands.

### Remote access & integrations

- [Remote access](./remote-access.md) - LAN/Tailscale pairing, desktop SSH, multi-route failover, load balancing, and linked environments.
- [Outside agents](./outside-agents.md) - Connecting Claude Code, Codex, or bots to Chitti over MCP, plus `chitti thread` host scripting.
- [Secrets](./secrets.md) - 1Password CLI references and private in-thread agent secret cards.
- [1Password service account](./secrets-1password-service-account.md) - Headless 1Password setup with a service account token.
- [1Password Connect](./secrets-1password-connect.md) - Headless 1Password setup with a Connect server.

### Operations, monitoring & admin

- [Running Chitti in the background](./background-service.md) - Background user service, `service.env`, Linux OOM protection, and `chitti doctor`.
- [Updating Chitti](./updating.md) - Updating desktop, servers, providers, Stable/Nightly tracks, and restart continuation.
- [Usage and limits](./usage.md) - Token/cost tracking, custom model pricing, pooled subscription quotas, CLIProxyAPI hubs, and HTTP quota sources.
- [Maintenance, power, and diagnostics](./diagnostics.md) - Background activity profiles, keep awake, Diagnostics UI, and `chitti trace`.
- [CLI reference (`chitti`)](./cli.md) - Complete overview of `chitti` subcommands.
- [Usage data and diagnostics](./telemetry.md) - What Chitti sends (nothing), and OTLP export to your own receiver.
- [Managed policy](./managed-policy.md) - Machine-wide enterprise configuration via JSON, macOS profiles, and Windows GPO/registry.
- [Open source licenses](./open-source-licenses.md) - Viewing third-party license notices in the app.
