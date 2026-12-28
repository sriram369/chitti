# Privacy

Chitti runs on your computer and keeps its data there. It has no accounts, no servers of its own, and sends no usage data, and no crash reports or diagnostics by itself.

## What stays on your computer

Everything Chitti saves is in one folder, `~/.chitti` by default (`CHITTI_HOME` changes it): your agents and their instructions, conversations, settings, logs and the local database. Sign-ins and API keys you add are kept there too, or in your system's keychain where Chitti uses it, as it does for email passwords. Deleting the folder deletes all of it.

Chitti listens only on your own computer unless you turn on sharing in **Settings → Sharing & access**.

## What leaves your computer

Chitti connects to other services only to do what you ask of it, or to keep itself working:

- **Your coding agents.** Claude, Codex and the other agents you use send your messages, and the files they read, to the company behind them under your own account and its terms. Chitti does not see or copy that traffic.
- **Update checks.** The desktop app and server ask GitHub whether there is a newer Chitti, and fetch an updated list of models from Chitti's repository. Chitti also asks npm and the agents' own download sites whether your installed agents are up to date.
- **Prices.** The Usage page downloads a public list of model prices from GitHub.
- **Services you connect.** GitHub, GitLab, Linear, Notion, Jira, MCP servers and others are contacted once you connect them, or when a project of yours uses them. Google Calendar and Gmail on the Apps page go through your Claude account, so Anthropic handles that connection. The Calendar page asks for your events that way, only while you look at it, and keeps no copy. When an agent changes an event, Chitti writes down on this computer which event and which agent. What agents read in an app goes to the company behind them.
- **Features you turn on.** Voice models come from Hugging Face and GitHub, the in-app browser from Google's download site, and cloud speech uses the provider you choose.
- **Your email.** If you connect a mailbox, Chitti talks to its mail servers directly. To find out who runs an address, it looks up the public mail record of the part after the @, never the whole address. Pictures in an email load from the web only when you press **Show pictures**. Agents read an account only if you turn that on for it, and what they read goes to the company behind them.
- **Error reports you make.** When Chitti shows an error, **Report on GitHub** opens a new public issue in your browser with the error, the Chitti version and the kind of computer filled in. Pressing the button sends that text to GitHub, and nobody else can read it until you submit it there. Chitti first takes out file locations, addresses, email addresses, keys and the name of your computer account. It cannot promise to catch everything, so read the text before you submit it.
- **Pages you open.** The in-app browser and links in conversations load what they point to, as any browser does.

Each of these services sees your IP address, as with any connection. None of them is told who you are by Chitti.

## Agent feedback and telemetry settings

The code Chitti is built on can send usage data to a server its maker runs. Chitti sets no such server, so the code has nowhere to send anything, whatever the settings say. The server only sends data if you build or start Chitti with your own `CHITTI_TELEMETRY_HOST`.

You can export traces, metrics and logs to a receiver you run. See [Diagnostics](./docs/user/telemetry.md).

## Changes

A change to what Chitti sends is a change to this file, and its history is public.

Questions or concerns: open an issue at <https://github.com/sriram369/chitti/issues>. For something that should not be public, follow [SECURITY.md](./SECURITY.md).
