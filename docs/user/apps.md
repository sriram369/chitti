# Apps

Let your [agents](./agents.md) work with the apps you already use. Open **Apps** in the icon rail on the left and press **Connect** next to an app.

| App             | How it connects                                                                        | Before an agent changes something                      |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Notion          | You sign in on Notion's own page.                                                      | It asks you.                                           |
| Linear          | You sign in on Linear's own page.                                                      | It asks you.                                           |
| Google Calendar | Through your Claude account, for agents that run on Claude.                            | It asks you.                                           |
| Gmail           | Through your Claude account, for agents that run on Claude.                            | It asks you.                                           |
| GitHub          | With GitHub's own tool, [GitHub CLI](https://cli.github.com), and a code it gives you. | An agent with full access does not ask. The others do. |

Chitti never sees your password for any of them.

## When an agent wants to change something

Agents read freely. A new page, a comment or anything else that changes the app waits for you, whatever the agent's [permission mode](./permission-modes.md) is. You see all of what it would send, above the message box in its chat and on the [dashboard](./dashboard.md). Press **Allow** and it happens. Press **Don't allow** and the agent hears that you said no.

What agents read in an app becomes part of their chat, so the company behind their model receives it. A page can also be written by someone who wants to trick your agent, so read what you allow.

## Choose who may use an app

**Manage** lists your agents with a switch for each one. It also has **Disconnect**, which deletes nothing in the app itself.

GitHub is for all agents, because they share the GitHub tool on your computer. Connecting or disconnecting there also counts for your terminal.

## Google Calendar

Connect Google Calendar once on [claude.ai](https://claude.ai/customize/connectors), then press **Connect** in Chitti. Your events are then on the [Calendar](./calendar.md) page. On a Claude plan for a team or company, an owner may have to allow it first. The other apps in your Claude account are [allowed together with it](./agents.md#connected-apps).

## Gmail

This is the easy way to let an agent send email: connect Gmail once on [claude.ai](https://claude.ai/customize/connectors), then press **Connect** in Chitti. Ask an agent for example "Tell Jo I am ten minutes late". You see who gets the email and all of what it says, and it goes out when you press **Allow**.

To read your inbox in Chitti, or to use iCloud, Yahoo, Fastmail or an agent that runs on Codex, connect your [email](./email.md) instead. You can have both.

## Other apps

Any other tool with an MCP server can be added in **Settings → Tools**. See [MCP servers and skills](./tools.md). Chitti does not ask before an agent changes something there.
