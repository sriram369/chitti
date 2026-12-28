<p align="center">
  <img src="./assets/prod/icon-linux-1024.png" width="96" height="96" alt="" />
</p>

<h1 align="center">Chitti</h1>

<p align="center">A desktop app for your own team of AI agents. <strong>Beta</strong>: early, and changing fast.</p>

<p align="center">
  <a href="https://github.com/sriram369/chitti/releases/latest"><strong>Download</strong></a> ·
  <a href="./docs/README.md">Docs</a> ·
  <a href="./CONTRIBUTING.md">Contribute</a> ·
  <a href="./PRIVACY.md">Privacy</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/meeting-room-dark.png" />
    <img src="./assets/readme/meeting-room-light.png" width="800" alt="A meeting room in Chitti: Maya, Nila and Theo each say what they will do before a launch." />
  </picture>
</p>

Give each agent a name, a job and its own instructions, then chat with it the way you would with a colleague. Chitti runs on your computer and uses the Claude, Codex or other subscription you already have.

## What you can do

- **Build a team.** Every agent has a name, a designation, a face, its own folder and its own `AGENTS.md`. Change the instructions in the app and they apply to that agent only, from the next message. Or just ask one of them: "Hire a marketing agent called Mike."
- **Switch models in the middle of a chat.** Start with Codex, carry on with Claude. The conversation goes along.
- **Hold a meeting.** Put several agents in one room. They answer you and each other, and pause for you after as many replies as you allow.
- **Know your customers.** A built-in CRM keeps customers and payments on your computer. Agents look things up and suggest changes, and you accept them.
- **See what needs you.** One page lists every question and approval your agents wait on. Answer the approvals right there.
- **Read and answer email.** Connect Gmail, iCloud, Yahoo or Fastmail with a code. If you allow it, agents read it and write drafts. An agent's email waits for your approval.
- **Connect your apps.** Notion, Linear, Google Calendar and GitHub, each with a sign-in in your browser. Agents ask you before they change anything in Notion, Linear or your calendar.
- **See your week.** Your Google Calendar as a week or a list. Agents add, move and cancel events or answer invitations, and only when you allow it.
- **Let them start by themselves.** Turn on a ready-made automation, such as a morning summary or a Friday report, and pick the agent and the time.
- **Let agents work.** They read and edit files, run commands, browse the web and hand work to each other. You choose how much they may do without asking.
- **Update with one click.** Chitti tells you when there is a new version, installs it, and shows you what changed. If the new version does not open, the old one comes back.
- **Keep it to yourself.** No account, no usage data, no Chitti server. Your agents, chats and settings stay in one folder on your computer. [Privacy](./PRIVACY.md) lists everything that leaves it.

## Coming soon

- **A phone app**, to chat with your agents and answer them from anywhere.
- **Cloud**, so your agents keep working while your computer is off.
- **App Studio.** Describe a small app, and your agents build it for you.

## Install

Chitti is a Mac app for now. Windows and Linux are planned. Paste this into Terminal. It puts the latest Chitti in Applications and opens it:

```sh
curl -fsSL https://github.com/sriram369/chitti/releases/latest/download/install-mac.sh | sh
```

Or download it from the [latest release](https://github.com/sriram369/chitti/releases/latest) and drag it into Applications:

| Mac           | File        |
| ------------- | ----------- |
| Apple silicon | `arm64.dmg` |
| Intel         | `x64.dmg`   |

Apple has not checked the app, so your Mac blocks a copy you downloaded in a browser the first time. Open **System Settings → Privacy & Security** and choose **Open Anyway**. The command above skips that step, and [the script](./scripts/install-mac.sh) checks the file against the release's checksum.

Then sign in to at least one agent. Chitti shows you how when you first open it, or do it yourself: install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`, or install [Codex](https://developers.openai.com/codex/cli) and run `codex login`.

Chitti runs on newer Macs with Apple silicon. The Intel version is untested: [tell us](https://github.com/sriram369/chitti/issues/new/choose) how it goes. If Chitti shows an error, press **Report on GitHub**. You read the report before anything is sent.

Every release lists the checksum of each file in `SHA256SUMS`. [Installing Chitti](./docs/user/install.md) has the details.

## Works with

Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot, and any agent that speaks [ACP](./docs/user/providers-acp.md).

## Build it yourself

```sh
git clone https://github.com/sriram369/chitti.git
cd chitti
vp i
vp run dev
```

This needs [Vite+](https://viteplus.dev/guide/) and [Rust](https://rustup.rs). See [CONTRIBUTING.md](./CONTRIBUTING.md).

## How it is made

The interface is React and TypeScript in an Electron window. A local TypeScript server runs the agents. Chitti's own records live in a small Rust program, `chitti-core`, that keeps them in SQLite and opens no network port. It also talks to your mail servers when you connect an email account. [Architecture](./docs/internals/01_architecture.md) has the full picture.

## Credits and license

Chitti is built on the source code of [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, Inc. **It is an unofficial project, not affiliated with, endorsed by, or maintained by T3 Tools, Inc.** See [NOTICE.md](./NOTICE.md).

[MIT License](./LICENSE)
